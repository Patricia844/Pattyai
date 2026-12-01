# PattyAI

PattyAI is a mobile-first technology news, learning and personal productivity application.

The news feed prioritizes Zimbabwean and African technology coverage, alongside selected global tech news. The **Grow** page provides starter skill paths and links to provider learning catalogs, distinguishing verified free options from catalogs where access or pricing should be checked. Its opportunity section imports future technology events from Meetup and open Zindi challenges; results are cached for 15 minutes. Sign in to save opportunities to your account, see them again under **Saved for later**, or add them to Goals with a date-based deadline. Meetup costs and Zindi challenge rules and eligibility may require visiting the organiser or challenge page.

## Run locally

### Frontend

```powershell
npm install
npm run dev
```

Open `http://127.0.0.1:5173`.

### Backend

The backend uses SQLite by default, preserving the current local setup. To use PostgreSQL, install and start Docker Desktop first.

```powershell
Copy-Item .env.example .env
docker compose up -d db
```

The sample `.env` is for local development only. Do not expose its password outside your machine.
PostgreSQL is published on `127.0.0.1:5433` to avoid conflicts with services already using the default port.

To copy the existing SQLite database into a **fresh, empty** PostgreSQL database:

```powershell
python -m pip install -r backend/requirements.txt
python -m backend.migrate_sqlite_to_postgres --sqlite-path backend/pattyai.db
```

Then start the API with the PostgreSQL settings:

```powershell
python -m uvicorn backend.main:app --env-file .env --host 127.0.0.1 --port 8000
```

API documentation is available at `http://127.0.0.1:8000/docs`.

The migration copies records but leaves the SQLite database unchanged as a backup.

## Daily news notifications

Install the backend dependencies, then generate a local Web Push key pair. The generated private key is written only to the ignored `.env` file:

```powershell
python -m pip install -r backend/requirements.txt
python -m backend.generate_vapid_keys
```

Restart the API after generating the keys. Sign in to PattyAI, open the bell settings, enable the daily briefing, and allow browser notifications. The briefing defaults to 8:00 AM in the user's local timezone and includes the latest RSS headline. News refreshes automatically once per local day when PattyAI is opened.

Web Push can arrive while the PattyAI page is closed, provided the browser permits background notifications and the API server is running with internet access at the scheduled time. On a deployed site, serve PattyAI over HTTPS and configure a real contact address in `VAPID_SUBJECT`. A stopped server or powered-off computer cannot send scheduled notifications.

## Deploy on Render

The root `render.yaml` defines a static frontend, a free FastAPI service, and a free PostgreSQL database in Frankfurt for testing. Render free web services sleep after 15 minutes without traffic, so the in-process 8:00 AM notification scheduler may miss reminders while the API is asleep. Free PostgreSQL expires after 30 days, so do not rely on it for lasting user data. The API runs one Uvicorn worker and one instance to avoid starting multiple schedulers.

1. Push this project to a GitHub repository. The `.gitignore` excludes local environment files, the virtual environment, build output, and the local SQLite database. Local accounts and data are not copied to the production database.
2. Before creating the Blueprint, generate Web Push keys locally with `python -m backend.generate_vapid_keys`. Keep `.env` private; Render will prompt for the public key, private key, and VAPID subject. Push reminders are not reliable on the free sleeping API.
3. In Render, choose **New → Blueprint**, select the repository, enter the VAPID values and the static site's expected HTTPS origin for `CORS_ORIGINS` (normally `https://pattyai-web.onrender.com`), then review the free plans and their limitations before confirming.
4. After the first deploy, verify the static site's actual URL and update `CORS_ORIGINS` on the API service if Render assigned a different hostname.
5. Confirm the API health endpoint returns `{"status":"ok","service":"PattyAI"}`, then open the static site, register a test account, and verify news, saved data, and notifications over HTTPS.

The frontend's `VITE_API_URL` is linked to the API's Render URL by the Blueprint. If you add a custom domain later, update `CORS_ORIGINS` to the custom frontend origin as well. If you need existing local data in production, migrate it separately into the new, empty PostgreSQL database before inviting users.
