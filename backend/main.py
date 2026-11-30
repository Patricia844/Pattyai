import asyncio
from concurrent.futures import ThreadPoolExecutor
import hashlib
import logging
import secrets
import sqlite3
from html import unescape
import re
import os
import json
import time
from contextlib import asynccontextmanager
from collections.abc import AsyncIterator
from html.parser import HTMLParser
from urllib import request as urllib_request
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Literal
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

import feedparser
from psycopg.errors import UniqueViolation
from fastapi import Depends, FastAPI, Header, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from pywebpush import WebPushException, webpush

logger = logging.getLogger(__name__)
VAPID_PUBLIC_KEY = os.getenv("VAPID_PUBLIC_KEY", "")
VAPID_PRIVATE_KEY = os.getenv("VAPID_PRIVATE_KEY", "")
VAPID_SUBJECT = os.getenv("VAPID_SUBJECT", "mailto:admin@example.com")
push_attempts: dict[int, datetime] = {}
meetup_events_cache: dict[str, object] = {"expires_at": 0.0, "opportunities": []}
zindi_challenges_cache: dict[str, object] = {"expires_at": 0.0, "opportunities": []}


async def daily_push_lifespan(_: FastAPI) -> AsyncIterator[None]:
    scheduler = asyncio.create_task(run_daily_push_scheduler())
    try:
        yield
    finally:
        scheduler.cancel()
        try:
            await scheduler
        except asyncio.CancelledError:
            pass


app = FastAPI(title="PattyAI API", version="0.1.0", lifespan=daily_push_lifespan)

allowed_origins = [
    origin.strip().rstrip("/")
    for origin in os.getenv(
        "CORS_ORIGINS",
        "http://localhost:5173,http://127.0.0.1:5173",
    ).split(",")
    if origin.strip()
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class TaskCreate(BaseModel):
    title: str
    category: str = "Learning"


class ReflectionCreate(BaseModel):
    entry: str


class TaskUpdate(BaseModel):
    title: str | None = None
    category: str | None = None
    done: bool | None = None


class RegisterRequest(BaseModel):
    name: str
    email: str
    password: str


class LoginRequest(BaseModel):
    email: str
    password: str


class AuthResponse(BaseModel):
    token: str
    user: dict


class AIRequest(BaseModel):
    mode: str = "summary"


class GoalCreate(BaseModel):
    title: str
    target: int = 1
    deadline: str | None = None


class GoalUpdate(BaseModel):
    title: str | None = None
    target: int | None = None
    progress: int | None = None
    deadline: str | None = None


class SavedOpportunityRequest(BaseModel):
    id: str = Field(min_length=1, max_length=500)
    title: str = Field(min_length=1, max_length=220)
    provider: Literal["Meetup", "Zindi"]
    url: str = Field(min_length=1, max_length=1000)
    start_at: str = Field(min_length=1, max_length=100)
    location: str = Field(max_length=160)
    organizer: str = Field(max_length=220)
    description: str = Field(max_length=500)
    cost: str = Field(max_length=160)
    deadline_label: str | None = Field(default=None, max_length=80)
    eligibility: str | None = Field(default=None, max_length=220)


class SavedOpportunityDelete(BaseModel):
    id: str = Field(min_length=1, max_length=500)


class BrowserPushSubscription(BaseModel):
    endpoint: str
    keys: dict[str, str]


class PushSubscriptionRequest(BaseModel):
    subscription: BrowserPushSubscription
    timezone_name: str
    daily_time: str = "08:00"


class PushSubscriptionDelete(BaseModel):
    endpoint: str


DATABASE_PATH = Path(__file__).with_name("pattyai.db")
DATABASE_URL = os.getenv("DATABASE_URL", f"sqlite:///{DATABASE_PATH.as_posix()}")
IS_POSTGRES = DATABASE_URL.startswith(("postgres://", "postgresql://"))
if DATABASE_URL.startswith("sqlite:///"):
    DATABASE_PATH = Path(DATABASE_URL.removeprefix("sqlite:///"))

RSS_SOURCES = [
    ("Zimbabwe", "Techzim", "https://www.techzim.co.zw/feed/"),
    ("Africa", "TechCabal", "https://techcabal.com/feed/"),
    ("Africa", "Disrupt Africa", "https://disruptafrica.com/feed/"),
    ("Africa", "Techpoint Africa", "https://techpoint.africa/feed/"),
    ("Africa", "TechMoran", "https://techmoran.com/feed/"),
    ("Africa", "WeeTracker", "https://weetracker.com/feed/"),
    ("Africa", "How we made it in Africa", "https://www.howwemadeitinafrica.com/feed"),
    ("Artificial Intelligence", "MIT Technology Review", "https://www.technologyreview.com/feed/"),
    ("Software Engineering", "GitHub Blog", "https://github.blog/feed/"),
    ("Cybersecurity", "Krebs on Security", "https://krebsonsecurity.com/feed/"),
    ("Artificial Intelligence", "Google Research", "https://feeds.feedburner.com/blogspot/gJZg"),
]


class DatabaseConnection:
    def __init__(self, connection, postgres: bool):
        self.connection = connection
        self.postgres = postgres

    def __enter__(self):
        self.connection.__enter__()
        return self

    def __exit__(self, exc_type, exc_value, traceback):
        try:
            return self.connection.__exit__(exc_type, exc_value, traceback)
        finally:
            self.connection.close()

    def execute(self, query: str, params=()):
        if self.postgres:
            query = query.replace("?", "%s")
        return self.connection.execute(query, params)

    def executescript(self, script: str) -> None:
        if not self.postgres:
            self.connection.executescript(script)
            return
        for statement in script.split(";"):
            if statement.strip():
                self.execute(statement)


def get_db() -> DatabaseConnection:
    if IS_POSTGRES:
        import psycopg
        from psycopg.rows import dict_row

        url = DATABASE_URL.replace("postgres://", "postgresql://", 1)
        connection = psycopg.connect(url, row_factory=dict_row)
    else:
        connection = sqlite3.connect(DATABASE_PATH)
        connection.row_factory = sqlite3.Row
    return DatabaseConnection(connection, IS_POSTGRES)


def initialize_database() -> None:
    with get_db() as db:
        schema = """
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                email TEXT NOT NULL UNIQUE,
                password_salt TEXT NOT NULL,
                password_hash TEXT NOT NULL,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS sessions (
                token TEXT PRIMARY KEY,
                user_id INTEGER NOT NULL,
                expires_at TEXT NOT NULL,
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS tasks (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                title TEXT NOT NULL,
                category TEXT NOT NULL DEFAULT 'Learning',
                done INTEGER NOT NULL DEFAULT 0,
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS reflections (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                entry TEXT NOT NULL,
                created_at TEXT NOT NULL,
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS articles (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                external_id TEXT NOT NULL UNIQUE,
                category TEXT NOT NULL,
                title TEXT NOT NULL,
                excerpt TEXT NOT NULL,
                source TEXT NOT NULL,
                url TEXT NOT NULL,
                published_at TEXT,
                fetched_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS ai_outputs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                article_id INTEGER NOT NULL,
                mode TEXT NOT NULL,
                content TEXT NOT NULL,
                is_ai_generated INTEGER NOT NULL DEFAULT 1,
                created_at TEXT NOT NULL,
                UNIQUE(article_id, mode),
                FOREIGN KEY (article_id) REFERENCES articles(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS goals (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                title TEXT NOT NULL,
                target INTEGER NOT NULL DEFAULT 1,
                progress INTEGER NOT NULL DEFAULT 0,
                deadline TEXT,
                created_at TEXT NOT NULL,
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS article_reads (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                article_id INTEGER NOT NULL,
                read_at TEXT NOT NULL,
                UNIQUE(user_id, article_id),
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
                FOREIGN KEY (article_id) REFERENCES articles(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS bookmarks (
                user_id INTEGER NOT NULL,
                article_id INTEGER NOT NULL,
                created_at TEXT NOT NULL,
                PRIMARY KEY (user_id, article_id),
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
                FOREIGN KEY (article_id) REFERENCES articles(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS saved_opportunities (
                user_id INTEGER NOT NULL,
                opportunity_id TEXT NOT NULL,
                opportunity_json TEXT NOT NULL,
                saved_at TEXT NOT NULL,
                PRIMARY KEY (user_id, opportunity_id),
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS push_subscriptions (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                endpoint TEXT NOT NULL UNIQUE,
                subscription_json TEXT NOT NULL,
                timezone_name TEXT NOT NULL,
                daily_time TEXT NOT NULL DEFAULT '08:00',
                last_sent_date TEXT,
                created_at TEXT NOT NULL,
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
            );
            """
        if IS_POSTGRES:
            schema = schema.replace(
                "INTEGER PRIMARY KEY AUTOINCREMENT", "BIGSERIAL PRIMARY KEY"
            )
            schema = schema.replace("user_id INTEGER NOT NULL", "user_id BIGINT NOT NULL")
            schema = schema.replace("article_id INTEGER NOT NULL", "article_id BIGINT NOT NULL")
            schema = schema.replace(
                "done INTEGER NOT NULL DEFAULT 0", "done BOOLEAN NOT NULL DEFAULT FALSE"
            )
            schema = schema.replace(
                "is_ai_generated INTEGER NOT NULL DEFAULT 1",
                "is_ai_generated BOOLEAN NOT NULL DEFAULT TRUE",
            )
        db.executescript(schema)


initialize_database()


def hash_password(password: str, salt: str) -> str:
    return hashlib.pbkdf2_hmac(
        "sha256",
        password.encode("utf-8"),
        salt.encode("utf-8"),
        iterations=600_000,
    ).hex()


def get_current_user(authorization: str | None = Header(default=None)) -> dict:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required",
        )

    token = authorization.removeprefix("Bearer ").strip()
    with get_db() as db:
        session = db.execute(
            "SELECT user_id, expires_at FROM sessions WHERE token = ?", (token,)
        ).fetchone()
        if not session:
            raise HTTPException(status_code=401, detail="Invalid session")

        expires_at = datetime.fromisoformat(session["expires_at"])
        if expires_at < datetime.now(timezone.utc):
            db.execute("DELETE FROM sessions WHERE token = ?", (token,))
            raise HTTPException(status_code=401, detail="Session expired")

        user = db.execute(
            "SELECT id, name, email FROM users WHERE id = ?", (session["user_id"],)
        ).fetchone()
        if not user:
            raise HTTPException(status_code=401, detail="User not found")

    return dict(user)


@app.get("/api/health")
def health() -> dict[str, str]:
    return {"status": "ok", "service": "PattyAI"}


@app.get("/api/notifications/vapid-public-key")
def get_vapid_public_key() -> dict[str, str]:
    if not VAPID_PUBLIC_KEY or not VAPID_PRIVATE_KEY:
        raise HTTPException(
            status_code=503,
            detail="Push notifications are not configured on the server.",
        )
    return {"public_key": VAPID_PUBLIC_KEY}


def validate_push_endpoint(endpoint: str) -> None:
    parsed = urlsplit(endpoint)
    hostname = (parsed.hostname or "").lower()
    try:
        port = parsed.port
    except ValueError:
        raise HTTPException(status_code=422, detail="Invalid push service endpoint.")
    trusted_host = (
        hostname == "fcm.googleapis.com"
        or hostname == "web.push.apple.com"
        or hostname.endswith(".push.apple.com")
        or hostname.endswith(".push.services.mozilla.com")
        or hostname.endswith(".notify.windows.com")
    )
    if parsed.scheme != "https" or parsed.username or port not in (None, 443) or not trusted_host:
        raise HTTPException(status_code=422, detail="Unsupported push service endpoint.")


@app.post("/api/notifications/subscription", status_code=201)
def save_push_subscription(
    payload: PushSubscriptionRequest,
    user: dict = Depends(get_current_user),
) -> dict[str, bool]:
    validate_push_endpoint(payload.subscription.endpoint)
    if not payload.subscription.keys.get("p256dh") or not payload.subscription.keys.get("auth"):
        raise HTTPException(status_code=422, detail="A valid browser push subscription is required.")
    try:
        ZoneInfo(payload.timezone_name)
    except (ZoneInfoNotFoundError, ValueError):
        raise HTTPException(status_code=422, detail="A valid timezone is required.")
    if not re.fullmatch(r"(?:[01]\d|2[0-3]):[0-5]\d", payload.daily_time):
        raise HTTPException(status_code=422, detail="Notification time must use HH:MM format.")
    if not VAPID_PUBLIC_KEY or not VAPID_PRIVATE_KEY:
        raise HTTPException(
            status_code=503,
            detail="Push notifications are not configured on the server.",
        )

    now = datetime.now(timezone.utc).isoformat()
    with get_db() as db:
        db.execute(
            """
            INSERT INTO push_subscriptions
                (user_id, endpoint, subscription_json, timezone_name, daily_time, created_at)
            VALUES (?, ?, ?, ?, ?, ?)
            ON CONFLICT(endpoint) DO UPDATE SET
                user_id = excluded.user_id,
                subscription_json = excluded.subscription_json,
                timezone_name = excluded.timezone_name,
                daily_time = excluded.daily_time
            """,
            (
                user["id"],
                payload.subscription.endpoint,
                payload.subscription.model_dump_json(),
                payload.timezone_name,
                payload.daily_time,
                now,
            ),
        )
    return {"enabled": True}


@app.delete("/api/notifications/subscription", status_code=204)
def delete_push_subscription(
    payload: PushSubscriptionDelete,
    user: dict = Depends(get_current_user),
) -> None:
    with get_db() as db:
        db.execute(
            "DELETE FROM push_subscriptions WHERE endpoint = ? AND user_id = ?",
            (payload.endpoint, user["id"]),
        )


@app.get("/api/articles")
def articles(limit: int = 30) -> list[dict]:
    limit = max(1, min(limit, 100))
    with get_db() as db:
        rows = db.execute(
            "SELECT id, category, title, excerpt, source, url, published_at FROM articles "
            "ORDER BY COALESCE(published_at, fetched_at) DESC LIMIT ?",
            (min(limit * 3, 300),),
        ).fetchall()
    zimbabwe = [dict(row) for row in rows if row["category"] == "Zimbabwe"]
    africa = [dict(row) for row in rows if row["category"] == "Africa"]
    other = [dict(row) for row in rows if row["category"] not in ("Zimbabwe", "Africa")]
    prioritized = []
    while zimbabwe or africa or other:
        if zimbabwe:
            prioritized.append(zimbabwe.pop(0))
        prioritized.extend(africa[:2])
        del africa[:2]
        if other:
            prioritized.append(other.pop(0))
    return prioritized[:limit]


@app.get("/api/bookmarks")
def get_bookmarks(user: dict = Depends(get_current_user)) -> list[dict]:
    with get_db() as db:
        rows = db.execute(
            """
            SELECT a.id, a.category, a.title, a.excerpt, a.source, a.url, a.published_at
            FROM bookmarks b
            JOIN articles a ON a.id = b.article_id
            WHERE b.user_id = ?
            ORDER BY b.created_at DESC
            """,
            (user["id"],),
        ).fetchall()
    return [dict(row) for row in rows]


@app.post("/api/bookmarks/{article_id}", status_code=201)
def add_bookmark(
    article_id: int,
    user: dict = Depends(get_current_user),
) -> dict[str, int]:
    with get_db() as db:
        article = db.execute(
            "SELECT id FROM articles WHERE id = ?",
            (article_id,),
        ).fetchone()
        if not article:
            raise HTTPException(status_code=404, detail="Article not found")
        db.execute(
            """
            INSERT INTO bookmarks (user_id, article_id, created_at)
            VALUES (?, ?, ?)
            ON CONFLICT(user_id, article_id) DO NOTHING
            """,
            (user["id"], article_id, datetime.now(timezone.utc).isoformat()),
        )
    return {"article_id": article_id}


@app.delete("/api/bookmarks/{article_id}", status_code=204)
def remove_bookmark(
    article_id: int,
    user: dict = Depends(get_current_user),
) -> None:
    with get_db() as db:
        db.execute(
            "DELETE FROM bookmarks WHERE user_id = ? AND article_id = ?",
            (user["id"], article_id),
        )


def clean_summary(summary: str) -> str:
    text = re.sub(r"<[^>]+>", " ", summary or "")
    text = re.sub(r"\s+", " ", unescape(text)).strip()
    return text[:260] or "Read the latest update from the original publisher."


class JSONLDParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self._capturing = False
        self._parts: list[str] = []
        self.documents: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag == "script" and dict(attrs).get("type") == "application/ld+json":
            self._capturing = True
            self._parts = []

    def handle_data(self, data: str) -> None:
        if self._capturing:
            self._parts.append(data)

    def handle_endtag(self, tag: str) -> None:
        if tag == "script" and self._capturing:
            self.documents.append("".join(self._parts))
            self._capturing = False
            self._parts = []


def _event_schema_nodes(value: object) -> list[dict]:
    if isinstance(value, list):
        return [node for item in value for node in _event_schema_nodes(item)]
    if not isinstance(value, dict):
        return []

    nodes = []
    schema_type = value.get("@type")
    if schema_type == "Event" or isinstance(schema_type, list) and "Event" in schema_type:
        nodes.append(value)
    for key in ("@graph", "mainEntity", "itemListElement"):
        nodes.extend(_event_schema_nodes(value.get(key)))
    return nodes


def parse_upcoming_meetup_events(html: str, now: datetime | None = None) -> list[dict]:
    parser = JSONLDParser()
    parser.feed(html)
    current_time = now or datetime.now(timezone.utc)
    if current_time.tzinfo is None:
        current_time = current_time.replace(tzinfo=timezone.utc)
    current_time = current_time.astimezone(timezone.utc)

    opportunities = []
    seen_urls = set()
    for document in parser.documents:
        try:
            schema = json.loads(document)
        except json.JSONDecodeError:
            logger.warning("Skipping malformed JSON-LD in Meetup event results.")
            continue

        for event in _event_schema_nodes(schema):
            event_url = event.get("url")
            if (
                not isinstance(event_url, str)
                or not event_url.startswith("https://www.meetup.com/")
                or event_url in seen_urls
            ):
                continue
            try:
                start_at = datetime.fromisoformat(
                    str(event["startDate"]).replace("Z", "+00:00")
                )
                if start_at.tzinfo is None:
                    start_at = start_at.replace(tzinfo=timezone.utc)
                start_at = start_at.astimezone(timezone.utc)
            except (KeyError, TypeError, ValueError):
                continue
            if start_at <= current_time:
                continue
            if event.get("eventStatus") not in (
                None,
                "https://schema.org/EventScheduled",
            ):
                continue

            event_name = str(event.get("name", "Meetup event"))
            organizer_data = event.get("organizer") or {}
            organizer = (
                organizer_data[0].get("name", "Meetup organizer")
                if isinstance(organizer_data, list) and organizer_data
                and isinstance(organizer_data[0], dict)
                else organizer_data.get("name", "Meetup organizer")
                if isinstance(organizer_data, dict)
                else "Meetup organizer"
            )
            raw_description = str(event.get("description", ""))
            description = re.sub(
                r"\s+",
                " ",
                unescape(re.sub(r"<[^>]+>", " ", raw_description)),
            ).strip()[:260]
            searchable_text = f"{event_name} {organizer} {raw_description}"
            if not re.search(
                r"\b(?:technology|tech|software|developer|development|programming|coding|"
                r"data|artificial intelligence|machine learning|cybersecurity|cyber security|"
                r"security|cloud|openinfra|digital|startup|innovation|engineering|robotics|"
                r"blockchain|fintech|hackathon|ai)\b",
                searchable_text,
                re.IGNORECASE,
            ):
                continue

            mode = str(event.get("eventAttendanceMode", ""))
            location_data = event.get("location") or {}
            if "OnlineEventAttendanceMode" in mode:
                location = "Online"
            elif "MixedEventAttendanceMode" in mode:
                location = "Hybrid"
            elif isinstance(location_data, dict):
                address = location_data.get("address")
                if isinstance(address, dict):
                    location = ", ".join(
                        str(address[key])
                        for key in ("addressLocality", "addressRegion", "addressCountry")
                        if address.get(key)
                    )
                else:
                    location = str(location_data.get("name") or address or "See event page")
            else:
                location = "See event page"

            opportunities.append(
                {
                    "id": event_url,
                    "title": clean_summary(event_name),
                    "provider": "Meetup",
                    "url": event_url,
                    "start_at": start_at.isoformat(),
                    "location": location,
                    "organizer": organizer,
                    "description": description,
                    "cost": "Check event page",
                }
            )
            seen_urls.add(event_url)

    return sorted(opportunities, key=lambda item: item["start_at"])[:30]


def parse_open_zindi_challenges(payload: dict, now: datetime | None = None) -> list[dict]:
    current_time = now or datetime.now(timezone.utc)
    if current_time.tzinfo is None:
        current_time = current_time.replace(tzinfo=timezone.utc)
    current_time = current_time.astimezone(timezone.utc)

    challenges = []
    for challenge in payload.get("data", []):
        if not isinstance(challenge, dict) or not challenge.get("open"):
            continue
        deadline_value = challenge.get("entries_close_at") or challenge.get("end_time")
        try:
            deadline = datetime.fromisoformat(str(deadline_value).replace("Z", "+00:00"))
            if deadline.tzinfo is None:
                deadline = deadline.replace(tzinfo=timezone.utc)
            deadline = deadline.astimezone(timezone.utc)
        except (TypeError, ValueError):
            continue
        if deadline <= current_time:
            continue

        challenge_id = str(challenge.get("id", "")).strip()
        if not challenge_id:
            continue
        difficulty = challenge.get("difficulty") or []
        difficulty_text = ", ".join(str(item) for item in difficulty) if isinstance(difficulty, list) else str(difficulty)
        access_flags = []
        if challenge.get("is_access_restricted"):
            access_flags.append("Restricted access")
        if challenge.get("secret_code_required"):
            access_flags.append("Secret code")
        if challenge.get("is_beginner_friendly"):
            access_flags.append("Beginner friendly")
        if not access_flags:
            access_flags.append("Open entry")

        challenges.append(
            {
                "id": f"https://zindi.world/competitions/{challenge_id}",
                "title": clean_summary(str(challenge.get("title", "Zindi challenge"))),
                "provider": "Zindi",
                "url": f"https://zindi.world/competitions/{challenge_id}",
                "start_at": deadline.isoformat(),
                "location": "Online",
                "organizer": str(challenge.get("organization") or "Zindi"),
                "description": (
                    f"{str(challenge.get('kind', 'Challenge')).title()}."
                    + (f" {difficulty_text} difficulty." if difficulty_text else "")
                    + " Check the challenge rules for full eligibility."
                ),
                "cost": str(challenge.get("reward") or "Prize details on Zindi").replace(
                    "\ufffd",
                    "€",
                ),
                "deadline_label": "Entries close",
                "eligibility": " · ".join(access_flags),
            }
        )
    return sorted(challenges, key=lambda item: item["start_at"])[:30]


def fetch_meetup_opportunities() -> list[dict]:
    request = urllib_request.Request(
        "https://www.meetup.com/find/?location=zw--Harare",
        headers={"User-Agent": "PattyAI/1.0 (+https://www.meetup.com/)"},
    )
    with urllib_request.urlopen(request, timeout=15) as response:
        if response.status != 200:
            raise URLError(f"Meetup returned HTTP {response.status}")
        html = response.read(2_000_000).decode("utf-8", errors="replace")
    return parse_upcoming_meetup_events(html)


def fetch_zindi_opportunities() -> list[dict]:
    request = urllib_request.Request(
        "https://api.zindi.world/v1/competitions?page=0&per_page=30&active=true",
        headers={
            "User-Agent": "PattyAI/1.0",
            "Accept": "application/json",
            "Origin": "https://zindi.world",
            "Referer": "https://zindi.world/competitions",
        },
    )
    with urllib_request.urlopen(request, timeout=15) as response:
        if response.status != 200:
            raise URLError(f"Zindi returned HTTP {response.status}")
        payload = json.loads(response.read(2_000_000).decode("utf-8", errors="replace"))
    return parse_open_zindi_challenges(payload)


@app.get("/api/opportunities/events")
def upcoming_opportunity_events(refresh: bool = False) -> dict:
    now = time.monotonic()
    if (
        not refresh
        and now < float(meetup_events_cache["expires_at"])
        and now < float(zindi_challenges_cache["expires_at"])
    ):
        return {
            "opportunities": (
                list(meetup_events_cache["opportunities"])
                + list(zindi_challenges_cache["opportunities"])
            ),
            "fetched_at": meetup_events_cache.get("fetched_at"),
            "source": "Meetup + Zindi",
        }

    meetup_warning = ""
    zindi_warning = ""
    with ThreadPoolExecutor(max_workers=2) as executor:
        meetup_future = executor.submit(fetch_meetup_opportunities)
        zindi_future = executor.submit(fetch_zindi_opportunities)
        try:
            meetup_opportunities = meetup_future.result()
        except (OSError, URLError, TimeoutError) as error:
            logger.warning("Could not refresh Meetup opportunity listings: %s", error)
            if meetup_events_cache["opportunities"]:
                meetup_opportunities = list(meetup_events_cache["opportunities"])
                meetup_warning = "Meetup live listings could not be refreshed; showing the last successful results."
            else:
                meetup_opportunities = []
                meetup_warning = "Meetup live listings are temporarily unavailable."
        try:
            zindi_opportunities = zindi_future.result()
        except (OSError, URLError, TimeoutError, json.JSONDecodeError) as error:
            logger.warning("Could not refresh Zindi challenge listings: %s", error)
            if zindi_challenges_cache["opportunities"]:
                zindi_opportunities = list(zindi_challenges_cache["opportunities"])
                zindi_warning = "Zindi live challenges could not be refreshed; showing the last successful results."
            else:
                zindi_opportunities = []
                zindi_warning = "Zindi live challenges are temporarily unavailable."

    fetched_at = datetime.now(timezone.utc).isoformat()
    meetup_events_cache.update(
        {
            "expires_at": time.monotonic() + 15 * 60,
            "opportunities": meetup_opportunities,
            "fetched_at": fetched_at,
        }
    )
    zindi_challenges_cache.update(
        {
            "expires_at": time.monotonic() + 15 * 60,
            "opportunities": zindi_opportunities,
            "fetched_at": fetched_at,
        }
    )
    opportunities = meetup_opportunities + zindi_opportunities
    warnings = [warning for warning in (locals().get("meetup_warning", ""), zindi_warning) if warning]
    if not opportunities:
        raise HTTPException(
            status_code=502,
            detail="Could not load live Meetup events or Zindi challenges. Please try again later.",
        )
    return {
        "opportunities": opportunities,
        "fetched_at": fetched_at,
        "source": "Meetup + Zindi",
        **({"warning": " ".join(warnings)} if warnings else {}),
    }


def validate_saved_opportunity(payload: SavedOpportunityRequest) -> None:
    parsed_url = urlsplit(payload.url)
    if (
        parsed_url.scheme != "https"
        or parsed_url.username
        or parsed_url.password
        or parsed_url.hostname not in ("www.meetup.com", "zindi.world")
        or not parsed_url.path
    ):
        raise HTTPException(status_code=422, detail="Unsupported opportunity link.")
    if payload.provider == "Meetup" and parsed_url.hostname != "www.meetup.com":
        raise HTTPException(status_code=422, detail="Meetup opportunities must link to Meetup.")
    if payload.provider == "Zindi" and parsed_url.hostname != "zindi.world":
        raise HTTPException(status_code=422, detail="Zindi opportunities must link to Zindi.")
    if payload.id != payload.url:
        raise HTTPException(status_code=422, detail="Opportunity ID must match its source link.")
    try:
        start_at = datetime.fromisoformat(payload.start_at.replace("Z", "+00:00"))
    except ValueError as error:
        raise HTTPException(status_code=422, detail="Opportunity date is invalid.") from error
    if start_at.tzinfo is None:
        raise HTTPException(status_code=422, detail="Opportunity date must include a timezone.")


@app.get("/api/opportunities/saved")
def get_saved_opportunities(user: dict = Depends(get_current_user)) -> list[dict]:
    with get_db() as db:
        rows = db.execute(
            "SELECT opportunity_json FROM saved_opportunities "
            "WHERE user_id = ? ORDER BY saved_at DESC",
            (user["id"],),
        ).fetchall()
    return [json.loads(row["opportunity_json"]) for row in rows]


@app.post("/api/opportunities/saved", status_code=201)
def save_opportunity(
    payload: SavedOpportunityRequest,
    user: dict = Depends(get_current_user),
) -> dict[str, str]:
    validate_saved_opportunity(payload)
    saved_at = datetime.now(timezone.utc).isoformat()
    with get_db() as db:
        db.execute(
            """
            INSERT INTO saved_opportunities
                (user_id, opportunity_id, opportunity_json, saved_at)
            VALUES (?, ?, ?, ?)
            ON CONFLICT(user_id, opportunity_id) DO UPDATE SET
                opportunity_json = excluded.opportunity_json,
                saved_at = excluded.saved_at
            """,
            (
                user["id"],
                payload.id,
                payload.model_dump_json(),
                saved_at,
            ),
        )
    return {"id": payload.id, "saved_at": saved_at}


@app.delete("/api/opportunities/saved", status_code=204)
def remove_saved_opportunity(
    payload: SavedOpportunityDelete,
    user: dict = Depends(get_current_user),
) -> None:
    with get_db() as db:
        db.execute(
            "DELETE FROM saved_opportunities WHERE user_id = ? AND opportunity_id = ?",
            (user["id"], payload.id),
        )


@app.post("/api/articles/refresh")
def refresh_articles() -> dict[str, int]:
    imported = 0
    now = datetime.now(timezone.utc).isoformat()

    with get_db() as db:
        for category, source, url in RSS_SOURCES:
            try:
                feed = feedparser.parse(url)
            except Exception:
                continue

            for entry in feed.entries[:10]:
                external_id = entry.get("id") or entry.get("link") or entry.get("title", "")
                if not external_id:
                    continue
                title = clean_summary(entry.get("title", "Technology update"))[:220]
                summary = clean_summary(entry.get("summary") or entry.get("description", ""))
                link = entry.get("link", "")
                published_time = entry.get("published_parsed") or entry.get("updated_parsed")
                try:
                    published = datetime(*published_time[:6], tzinfo=timezone.utc).isoformat()
                except (TypeError, ValueError, OverflowError):
                    published = now

                cursor = db.execute(
                    """
                    INSERT INTO articles
                        (external_id, category, title, excerpt, source, url, published_at, fetched_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                    ON CONFLICT(external_id) DO UPDATE SET
                        category = excluded.category,
                        title = excluded.title,
                        excerpt = excluded.excerpt,
                        source = excluded.source,
                        url = excluded.url,
                        published_at = excluded.published_at,
                        fetched_at = excluded.fetched_at
                    """,
                    (external_id, category, title, summary, source, link, published, now),
                )
                if cursor.rowcount:
                    imported += 1

    return {"imported": imported}


def send_due_daily_pushes() -> None:
    if not VAPID_PUBLIC_KEY or not VAPID_PRIVATE_KEY:
        return

    now = datetime.now(timezone.utc)
    with get_db() as db:
        subscriptions = db.execute(
            "SELECT id, endpoint, subscription_json, timezone_name, daily_time, last_sent_date "
            "FROM push_subscriptions"
        ).fetchall()

    due_subscriptions = []
    for subscription in subscriptions:
        try:
            local_now = now.astimezone(ZoneInfo(subscription["timezone_name"]))
        except (ZoneInfoNotFoundError, ValueError):
            logger.warning("Skipping push subscription with an invalid timezone.")
            continue
        local_date = local_now.date().isoformat()
        last_attempt = push_attempts.get(subscription["id"])
        if (
            local_now.strftime("%H:%M") == subscription["daily_time"]
            and subscription["last_sent_date"] != local_date
            and (last_attempt is None or now - last_attempt >= timedelta(minutes=10))
        ):
            due_subscriptions.append((subscription, local_date))

    if not due_subscriptions:
        return

    refresh_articles()
    with get_db() as db:
        latest_article = db.execute(
            "SELECT title, source FROM articles "
            "ORDER BY COALESCE(published_at, fetched_at) DESC LIMIT 1"
        ).fetchone()

    headline = latest_article["title"] if latest_article else "Your daily technology briefing is ready."
    source = latest_article["source"] if latest_article else ""
    notification = json.dumps({
        "title": "PattyAI · Daily tech briefing",
        "body": f"{headline} · {source}" if source else headline,
        "url": "/",
    })

    for subscription, local_date in due_subscriptions:
        push_attempts[subscription["id"]] = now
        try:
            webpush(
                subscription_info=json.loads(subscription["subscription_json"]),
                data=notification,
                vapid_private_key=VAPID_PRIVATE_KEY,
                vapid_claims={"sub": VAPID_SUBJECT},
                timeout=10,
                ttl=86400,
            )
        except WebPushException as error:
            response = error.response
            if response is not None and response.status_code in (404, 410):
                with get_db() as db:
                    db.execute(
                        "DELETE FROM push_subscriptions WHERE id = ?",
                        (subscription["id"],),
                    )
                push_attempts.pop(subscription["id"], None)
                logger.info("Removed an expired push subscription.")
            else:
                logger.exception("Could not deliver a daily PattyAI push notification.")
            continue
        except (ValueError, KeyError, TypeError):
            logger.exception("Stored PattyAI push subscription data is invalid.")
            continue

        with get_db() as db:
            db.execute(
                "UPDATE push_subscriptions SET last_sent_date = ? WHERE id = ?",
                (local_date, subscription["id"]),
            )
        push_attempts.pop(subscription["id"], None)


async def run_daily_push_scheduler() -> None:
    while True:
        try:
            await asyncio.to_thread(send_due_daily_pushes)
        except Exception:
            logger.exception("Daily PattyAI push scheduler encountered an error.")
        await asyncio.sleep(30)


def get_local_ai_output(article: sqlite3.Row, mode: str) -> dict:
    if mode == "explain":
        content = (
            f"This update concerns {article['category'].lower()} and is about "
            f"{article['title']}. In simple terms: {article['excerpt']} "
            "The key idea is to connect the change in this story to the underlying "
            "technology, why it matters, and what practical effect it may have."
        )
    else:
        content = (
            f"Summary: {article['title']}.\n\n"
            f"{article['excerpt']}\n\n"
            f"Main theme: developments in {article['category'].lower()}. "
            "This is a local fallback summary generated from the publisher excerpt."
        )
    return {"content": content, "is_ai_generated": True, "provider": "PattyAI local fallback"}


def call_openai_compatible(article: sqlite3.Row, mode: str) -> dict | None:
    api_key = os.getenv("PATTYAI_API_KEY") or os.getenv("OPENAI_API_KEY")
    if not api_key:
        return None

    base_url = os.getenv("PATTYAI_API_BASE", "https://api.openai.com/v1").rstrip("/")
    model = os.getenv("PATTYAI_MODEL", "gpt-4o-mini")
    instruction = (
        "Summarise this technology news article concisely in 3-5 bullet points."
        if mode == "summary"
        else "Explain this technology article in simple language, define important terms, and suggest one practical learning activity."
    )
    prompt = (
        f"{instruction}\n\n"
        f"Title: {article['title']}\n"
        f"Category: {article['category']}\n"
        f"Publisher: {article['source']}\n"
        f"Excerpt: {article['excerpt']}"
    )

    payload = json.dumps({
        "model": model,
        "temperature": 0.2,
        "messages": [
            {"role": "system", "content": "You are PattyAI, a factual and transparent learning assistant. Clearly distinguish AI analysis from publisher reporting."},
            {"role": "user", "content": prompt},
        ],
    }).encode("utf-8")
    req = urllib_request.Request(
        f"{base_url}/chat/completions",
        data=payload,
        headers={
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
        },
        method="POST",
    )

    try:
        with urllib_request.urlopen(req, timeout=30) as response:
            data = json.loads(response.read().decode("utf-8"))
        content = data["choices"][0]["message"]["content"].strip()
        return {"content": content, "is_ai_generated": True, "provider": model}
    except (HTTPError, URLError, KeyError, json.JSONDecodeError, TimeoutError):
        return None


@app.post("/api/articles/{article_id}/ai")
def explain_article(
    article_id: int,
    payload: AIRequest,
    user: dict = Depends(get_current_user),
) -> dict:
    mode = payload.mode if payload.mode in {"summary", "explain"} else "summary"
    with get_db() as db:
        cached = db.execute(
            "SELECT content, is_ai_generated FROM ai_outputs WHERE article_id = ? AND mode = ?",
            (article_id, mode),
        ).fetchone()
        if cached:
            return {
                "content": cached["content"],
                "is_ai_generated": bool(cached["is_ai_generated"]),
                "provider": "PattyAI cache",
            }

        article = db.execute(
            "SELECT id, category, title, excerpt, source FROM articles WHERE id = ?",
            (article_id,),
        ).fetchone()
        if not article:
            raise HTTPException(status_code=404, detail="Article not found")

        result = call_openai_compatible(article, mode) or get_local_ai_output(article, mode)
        db.execute(
            """
            INSERT INTO ai_outputs (article_id, mode, content, is_ai_generated, created_at)
            VALUES (?, ?, ?, TRUE, ?)
            """,
            (article_id, mode, result["content"], datetime.now(timezone.utc).isoformat()),
        )

    return result


@app.post("/api/articles/{article_id}/read", status_code=204)
def mark_article_read(
    article_id: int,
    user: dict = Depends(get_current_user),
) -> None:
    with get_db() as db:
        article = db.execute(
            "SELECT id FROM articles WHERE id = ?",
            (article_id,),
        ).fetchone()
        if not article:
            raise HTTPException(status_code=404, detail="Article not found")
        db.execute(
            """
            INSERT INTO article_reads (user_id, article_id, read_at)
            VALUES (?, ?, ?)
            ON CONFLICT(user_id, article_id) DO UPDATE SET read_at = excluded.read_at
            """,
            (user["id"], article_id, datetime.now(timezone.utc).isoformat()),
        )


@app.post("/api/auth/register", status_code=201)
def register(payload: RegisterRequest) -> AuthResponse:
    name = payload.name.strip()
    email = payload.email.strip().lower()

    if len(name) < 2:
        raise HTTPException(status_code=422, detail="Name must be at least 2 characters")
    if "@" not in email or "." not in email:
        raise HTTPException(status_code=422, detail="Enter a valid email address")
    if len(payload.password) < 8:
        raise HTTPException(status_code=422, detail="Password must be at least 8 characters")

    salt = secrets.token_hex(16)
    password_hash = hash_password(payload.password, salt)

    with get_db() as db:
        try:
            cursor = db.execute(
                """
                INSERT INTO users (name, email, password_salt, password_hash, created_at)
                VALUES (?, ?, ?, ?, ?)
                RETURNING id
                """,
                (name, email, salt, password_hash, datetime.now(timezone.utc).isoformat()),
            )
            user_id = cursor.fetchone()["id"]
        except (sqlite3.IntegrityError, UniqueViolation):
            raise HTTPException(status_code=409, detail="An account with this email already exists")

    return create_session(user_id, {"id": user_id, "name": name, "email": email})


@app.post("/api/auth/login")
def login(payload: LoginRequest) -> AuthResponse:
    email = payload.email.strip().lower()
    with get_db() as db:
        user = db.execute(
            "SELECT id, name, email, password_salt, password_hash FROM users WHERE email = ?",
            (email,),
        ).fetchone()

    if not user:
        raise HTTPException(status_code=401, detail="Email or password is incorrect")

    supplied_hash = hash_password(payload.password, user["password_salt"])
    if not secrets.compare_digest(supplied_hash, user["password_hash"]):
        raise HTTPException(status_code=401, detail="Email or password is incorrect")

    user_data = {"id": user["id"], "name": user["name"], "email": user["email"]}
    return create_session(user["id"], user_data)


def create_session(user_id: int, user: dict) -> AuthResponse:
    token = secrets.token_urlsafe(48)
    expires_at = datetime.now(timezone.utc) + timedelta(days=7)
    with get_db() as db:
        db.execute(
            "INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)",
            (token, user_id, expires_at.isoformat()),
        )
    return AuthResponse(token=token, user=user)


@app.post("/api/auth/logout", status_code=204)
def logout(authorization: str | None = Header(default=None)) -> None:
    if authorization and authorization.startswith("Bearer "):
        token = authorization.removeprefix("Bearer ").strip()
        with get_db() as db:
            db.execute("DELETE FROM sessions WHERE token = ?", (token,))


@app.get("/api/tasks")
def get_tasks(user: dict = Depends(get_current_user)) -> list[dict]:
    with get_db() as db:
        rows = db.execute(
            "SELECT id, title, category, done FROM tasks WHERE user_id = ? ORDER BY id",
            (user["id"],),
        ).fetchall()
    return [dict(row) for row in rows]


@app.post("/api/tasks", status_code=201)
def create_task(payload: TaskCreate, user: dict = Depends(get_current_user)) -> dict:
    with get_db() as db:
        cursor = db.execute(
            "INSERT INTO tasks (user_id, title, category, done) VALUES (?, ?, ?, FALSE) RETURNING id",
            (user["id"], payload.title.strip(), payload.category),
        )
        task_id = cursor.fetchone()["id"]
    return {"id": task_id, "title": payload.title.strip(), "category": payload.category, "done": False}


@app.put("/api/tasks/{task_id}")
def update_task(
    task_id: int,
    payload: TaskUpdate,
    user: dict = Depends(get_current_user),
) -> dict:
    with get_db() as db:
        task = db.execute(
            "SELECT id FROM tasks WHERE id = ? AND user_id = ?",
            (task_id, user["id"]),
        ).fetchone()
        if not task:
            raise HTTPException(status_code=404, detail="Task not found")

        updates: list[str] = []
        values: list[object] = []
        if payload.title is not None:
            updates.append("title = ?")
            values.append(payload.title.strip())
        if payload.category is not None:
            updates.append("category = ?")
            values.append(payload.category)
        if payload.done is not None:
            updates.append("done = ?")
            values.append(payload.done)

        if updates:
            values.extend([task_id, user["id"]])
            db.execute(
                f"UPDATE tasks SET {', '.join(updates)} WHERE id = ? AND user_id = ?",
                values,
            )

        updated = db.execute(
            "SELECT id, title, category, done FROM tasks WHERE id = ? AND user_id = ?",
            (task_id, user["id"]),
        ).fetchone()
    return dict(updated)


@app.delete("/api/tasks/{task_id}", status_code=204)
def delete_task(task_id: int, user: dict = Depends(get_current_user)) -> None:
    with get_db() as db:
        cursor = db.execute(
            "DELETE FROM tasks WHERE id = ? AND user_id = ?",
            (task_id, user["id"]),
        )
        if cursor.rowcount == 0:
            raise HTTPException(status_code=404, detail="Task not found")


@app.get("/api/reflections")
def get_reflections(user: dict = Depends(get_current_user)) -> list[dict]:
    with get_db() as db:
        rows = db.execute(
            "SELECT id, entry, created_at FROM reflections WHERE user_id = ? ORDER BY id DESC",
            (user["id"],),
        ).fetchall()
    return [dict(row) for row in rows]


@app.post("/api/reflections", status_code=201)
def create_reflection(
    payload: ReflectionCreate,
    user: dict = Depends(get_current_user),
) -> dict:
    with get_db() as db:
        cursor = db.execute(
            "INSERT INTO reflections (user_id, entry, created_at) VALUES (?, ?, ?) RETURNING id",
            (user["id"], payload.entry, datetime.now(timezone.utc).isoformat()),
        )
        reflection_id = cursor.fetchone()["id"]
    return {"id": reflection_id, "entry": payload.entry}


@app.delete("/api/reflections/{reflection_id}", status_code=204)
def delete_reflection(
    reflection_id: int,
    user: dict = Depends(get_current_user),
) -> None:
    with get_db() as db:
        cursor = db.execute(
            "DELETE FROM reflections WHERE id = ? AND user_id = ?",
            (reflection_id, user["id"]),
        )
        if cursor.rowcount == 0:
            raise HTTPException(status_code=404, detail="Reflection not found")


@app.get("/api/goals")
def get_goals(user: dict = Depends(get_current_user)) -> list[dict]:
    with get_db() as db:
        rows = db.execute(
            "SELECT id, title, target, progress, deadline, created_at "
            "FROM goals WHERE user_id = ? ORDER BY id",
            (user["id"],),
        ).fetchall()
    return [dict(row) for row in rows]


@app.post("/api/goals", status_code=201)
def create_goal(payload: GoalCreate, user: dict = Depends(get_current_user)) -> dict:
    title = payload.title.strip()
    if not title:
        raise HTTPException(status_code=422, detail="Goal title is required")
    target = max(1, payload.target)
    with get_db() as db:
        cursor = db.execute(
            """
            INSERT INTO goals (user_id, title, target, progress, deadline, created_at)
            VALUES (?, ?, ?, 0, ?, ?) RETURNING id
            """,
            (user["id"], title, target, payload.deadline, datetime.now(timezone.utc).isoformat()),
        )
        goal_id = cursor.fetchone()["id"]
    return {
        "id": goal_id,
        "title": title,
        "target": target,
        "progress": 0,
        "deadline": payload.deadline,
    }


@app.put("/api/goals/{goal_id}")
def update_goal(
    goal_id: int,
    payload: GoalUpdate,
    user: dict = Depends(get_current_user),
) -> dict:
    with get_db() as db:
        goal = db.execute(
            "SELECT id, target FROM goals WHERE id = ? AND user_id = ?",
            (goal_id, user["id"]),
        ).fetchone()
        if not goal:
            raise HTTPException(status_code=404, detail="Goal not found")

        updates: list[str] = []
        values: list[object] = []
        if payload.title is not None:
            updates.append("title = ?")
            values.append(payload.title.strip())
        if payload.target is not None:
            updates.append("target = ?")
            values.append(max(1, payload.target))
        if payload.progress is not None:
            target = payload.target if payload.target is not None else goal["target"]
            updates.append("progress = ?")
            values.append(max(0, min(target, payload.progress)))
        if payload.deadline is not None:
            updates.append("deadline = ?")
            values.append(payload.deadline)

        if updates:
            values.extend([goal_id, user["id"]])
            db.execute(
                f"UPDATE goals SET {', '.join(updates)} WHERE id = ? AND user_id = ?",
                values,
            )
        row = db.execute(
            "SELECT id, title, target, progress, deadline, created_at "
            "FROM goals WHERE id = ? AND user_id = ?",
            (goal_id, user["id"]),
        ).fetchone()
    return dict(row)


@app.delete("/api/goals/{goal_id}", status_code=204)
def delete_goal(goal_id: int, user: dict = Depends(get_current_user)) -> None:
    with get_db() as db:
        cursor = db.execute(
            "DELETE FROM goals WHERE id = ? AND user_id = ?",
            (goal_id, user["id"]),
        )
        if cursor.rowcount == 0:
            raise HTTPException(status_code=404, detail="Goal not found")


@app.get("/api/coach/review")
def coach_review(user: dict = Depends(get_current_user)) -> dict:
    with get_db() as db:
        tasks = db.execute(
            "SELECT title, done FROM tasks WHERE user_id = ? ORDER BY id",
            (user["id"],),
        ).fetchall()
        reflection = db.execute(
            "SELECT entry FROM reflections WHERE user_id = ? ORDER BY id DESC LIMIT 1",
            (user["id"],),
        ).fetchone()
        goals = db.execute(
            "SELECT title, target, progress FROM goals WHERE user_id = ?",
            (user["id"],),
        ).fetchall()

    total = len(tasks)
    completed = sum(1 for task in tasks if task["done"])
    incomplete = total - completed
    completion_rate = round((completed / total) * 100) if total else 0

    if total == 0:
        headline = "You have not committed to anything yet."
        feedback = "Set three meaningful priorities. A day without clear commitments is a day your attention is choosing for you."
        action = "Add your top three priorities now."
    elif incomplete:
        unfinished = [task["title"] for task in tasks if not task["done"]][:3]
        headline = f"{incomplete} priority{'ies' if incomplete != 1 else ' is'} still incomplete."
        feedback = (
            f"You completed {completed} of {total} priorities ({completion_rate}%). "
            f"Start with '{unfinished[0]}'; do not add another commitment until it moves forward."
        )
        action = "Complete or explicitly reschedule one priority in the next 25 minutes."
    else:
        headline = "Your priorities are complete."
        feedback = "You kept your commitments. Protect this standard: record what worked and choose only the next useful goal."
        action = "Write a brief reflection and plan tomorrow before stopping."

    active_goals = [
        {"title": goal["title"], "progress": goal["progress"], "target": goal["target"]}
        for goal in goals
    ]
    return {
        "headline": headline,
        "feedback": feedback,
        "action": action,
        "completion_rate": completion_rate,
        "completed": completed,
        "incomplete": incomplete,
        "active_goals": active_goals,
        "has_reflection": reflection is not None,
    }


@app.get("/api/dashboard")
def dashboard_stats(user: dict = Depends(get_current_user)) -> dict:
    with get_db() as db:
        tasks = db.execute(
            "SELECT done FROM tasks WHERE user_id = ?",
            (user["id"],),
        ).fetchall()
        goals = db.execute(
            "SELECT progress, target FROM goals WHERE user_id = ?",
            (user["id"],),
        ).fetchall()
        reflections = db.execute(
            "SELECT id FROM reflections WHERE user_id = ?",
            (user["id"],),
        ).fetchall()
        articles_read = db.execute(
            "SELECT COUNT(*) AS count FROM article_reads WHERE user_id = ?",
            (user["id"],),
        ).fetchone()

    total_tasks = len(tasks)
    completed_tasks = sum(1 for task in tasks if task["done"])
    completion_rate = round((completed_tasks / total_tasks) * 100) if total_tasks else 0
    completed_goals = sum(
        1 for goal in goals if goal["progress"] >= goal["target"]
    )

    return {
        "tasks_total": total_tasks,
        "tasks_completed": completed_tasks,
        "task_completion_rate": completion_rate,
        "active_goals": len(goals),
        "completed_goals": completed_goals,
        "reflection_count": len(reflections),
        "articles_read": articles_read["count"] if articles_read else 0,
    }
