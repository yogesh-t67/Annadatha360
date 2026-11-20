"""Settings, read from the environment (or a .env file next to the server)."""

from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    app_env: str = "development"  # development | staging | production
    # Its own database: Aadhaar data never shares a database with the farmer app or the ERP.
    database_url: str = "postgresql+psycopg://aadhaar:aadhaar@localhost:5447/aadhaar_scan"

    jwt_secret: str = "dev-only-change-me"
    token_hours: int = 12  # a staff member logs in again after a working day

    # Encrypts the Aadhaar number and every personal detail at rest (AES-256-GCM). 32 bytes, base64.
    # Losing it makes every saved record unreadable: keep a copy outside the server.
    data_key: str = ""
    # Makes a searchable fingerprint of the Aadhaar number (HMAC-SHA256), so a number can be found or a repeat
    # scan spotted without decrypting anything. 32 bytes, base64. Different from data_key.
    lookup_key: str = ""

    # The first admin, created on start-up when there are no users yet. Change the password after the first login.
    first_admin_email: str = ""
    first_admin_password: str = ""
    first_admin_name: str = "Admin"

    cors_origins: str = ""  # comma-separated, for the admin website in development
    max_image_bytes: int = 600_000  # one flattened card image sent back with a record

    # TEMPORARY, for comparing card readers: keep each scanned photo (encrypted with data_key) and what the
    # current reader made of it, in test_photo_dir. Off unless switched on; the folder is emptied after the test.
    keep_test_photos: bool = False
    test_photo_dir: str = "/test-photos"

    @property
    def is_dev(self) -> bool:
        return self.app_env == "development"


@lru_cache
def get_settings() -> Settings:
    return Settings()
