import base64
from pathlib import Path

from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import ec


ENV_PATH = Path(__file__).resolve().parent.parent / ".env"


def main() -> None:
    if not ENV_PATH.exists():
        raise SystemExit("Create .env from .env.example before generating push keys.")

    content = ENV_PATH.read_text(encoding="utf-8")
    values = {"VAPID_PUBLIC_KEY": "", "VAPID_PRIVATE_KEY": ""}
    for line in content.splitlines():
        key, separator, value = line.partition("=")
        if separator and key in values:
            values[key] = value
    if all(values.values()):
        print("VAPID keys are already configured in .env.")
        return
    if any(values.values()):
        raise SystemExit("VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY must both be empty or configured.")

    private_key = ec.generate_private_key(ec.SECP256R1())
    private_der = private_key.private_bytes(
        encoding=serialization.Encoding.DER,
        format=serialization.PrivateFormat.PKCS8,
        encryption_algorithm=serialization.NoEncryption(),
    )
    public_key = private_key.public_key().public_bytes(
        encoding=serialization.Encoding.X962,
        format=serialization.PublicFormat.UncompressedPoint,
    )
    public_value = base64.urlsafe_b64encode(public_key).decode("ascii").rstrip("=")
    private_value = base64.b64encode(private_der).decode("ascii")

    remaining_lines = [
        line for line in content.splitlines()
        if line.partition("=")[0] not in values
    ]
    remaining_lines.extend([
        f"VAPID_PUBLIC_KEY={public_value}",
        f"VAPID_PRIVATE_KEY={private_value}",
    ])
    ENV_PATH.write_text("\n".join(remaining_lines) + "\n", encoding="utf-8")
    print("Generated Web Push keys in .env. Restart the API to load them.")


if __name__ == "__main__":
    main()
