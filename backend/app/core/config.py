import os
from functools import lru_cache

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    # ANNADATA_ENV_FILE="" disables the .env file (the test suite does this so local keys don't leak into tests).
    model_config = SettingsConfigDict(env_file=os.getenv("ANNADATA_ENV_FILE", ".env") or None, extra="ignore")

    app_env: str = "development"
    database_url: str = "postgresql+psycopg://annadata:annadata@localhost:5432/annadata"

    jwt_secret: str = "change-me"
    jwt_algorithm: str = "HS256"
    access_token_ttl_minutes: int = 60
    refresh_token_ttl_days: int = 60

    # --- SMS / OTP ---
    sms_provider: str = "console"  # "console" (dev: log only) | "msg91"
    msg91_auth_key: str = ""
    msg91_otp_template_id: str = ""  # DLT-approved template registered in MSG91
    otp_ttl_seconds: int = 300
    otp_max_attempts: int = 5
    otp_resend_cooldown_seconds: int = 30
    otp_max_sends_per_hour: int = 5
    # Closed-beta testers: these numbers log in with OTP_TEST_CODE and no SMS is sent. Refused in production.
    otp_test_numbers: list[str] = []
    otp_test_code: str = ""
    # Closed-beta APK: POST /auth/guest creates an account without a phone number, so testers can use every
    # feature without SMS. Refused in production.
    guest_login_enabled: bool = False
    # Demo builds (no SMS yet): farmers log in with phone + password instead of an SMS code. Farmers without a
    # password of their own (e.g. imported from a village list) use DEMO_DEFAULT_PASSWORD. Refused in production.
    demo_password_login: bool = False
    demo_default_password: str = "1234"
    # DEVELOPMENT ONLY: keep an encrypted copy of every password set while this is on (ERP accounts and farmers'
    # demo passwords), so the Super Admin can read it. Off by default; the server refuses to start in production.
    dev_show_passwords: bool = False

    # --- Weather (Open-Meteo) ---
    open_meteo_base_url: str = "https://api.open-meteo.com"
    open_meteo_api_key: str = ""  # only needed on the commercial plan
    weather_cache_ttl_seconds: int = 1800

    # --- Market prices (data.gov.in / Agmarknet) ---
    data_gov_in_api_key: str = ""
    market_states: list[str] = ["Andhra Pradesh", "Telangana"]

    # --- AI (Claude) ---
    # "anthropic" | "fake" (canned replies, no key) | "gemini" (free Google tier, TESTING ONLY).
    # fake and gemini are refused in production.
    ai_provider: str = "anthropic"
    anthropic_api_key: str = ""
    # Gemini free tier: Google may use what you send to improve its products. Test data only — never real farmers'.
    gemini_api_key: str = ""
    gemini_model: str = "gemini-3.8-flash"
    # Server voice (Telugu answers): a natural male Gemini voice, trying these TTS models in order.
    gemini_tts_voice: str = "Charon"
    gemini_tts_models: list[str] = ["gemini-3.8-flash-tts", "gemini-3.8-flash-lite-tts", "gemini-3.1-flash-tts-preview"]
    # Tried in order when the model above is out of its free daily quota or overloaded (each model has its own).
    gemini_fallback_models: list[str] = [
        "gemini-3.7-flash",
        "gemini-3.6-flash",
        "gemini-3.5-flash",
        "gemini-3-flash-preview",
        "gemini-3.5-flash-lite",
        "gemini-3.1-flash-lite",
    ]
    # Live answers (the farmer is waiting, voice + text arrive piece by piece): fastest models first. Measured
    # 2026-11-24: the lite models start answering in 1-5 s while the bigger flash models were often overloaded.
    gemini_live_models: list[str] = [
        "gemini-3.5-flash-lite",
        "gemini-3.1-flash-lite",
        "gemini-3-flash-preview",
        "gemini-3.8-flash",
    ]
    gemini_base_url: str = "https://generativelanguage.googleapis.com/v1beta/openai/"
    ai_model: str = "claude-opus-5-5"
    ai_chat_effort: str = "low"
    ai_diagnosis_effort: str = "medium"
    ai_monthly_budget_usd: float = 50.0  # dev-sandbox placeholder; raise before launch
    # Headroom kept for the call about to be made, so the last call of the month can't overshoot much.
    ai_call_reserve_usd: float = 0.20
    ai_farmer_daily_request_limit: int = 30
    ai_chat_history_messages: int = 20
    # Full text of farmers' questions and answers is kept this many days; the nightly job keeps short summaries
    # (jobs/summarize_conversations.py) and deletes older text once it is summarised.
    chat_raw_retention_days: int = 30

    # --- Payments ---
    payment_provider: str = "fake"  # "fake" (dev: no money moves) | "razorpay"
    razorpay_key_id: str = ""
    razorpay_key_secret: str = ""
    razorpay_webhook_secret: str = ""
    order_payment_window_minutes: int = 30  # unpaid orders are cancelled and stock released after this
    cod_enabled: bool = False  # cash on delivery
    cod_max_order_rupees: int = 5000  # COD orders above this must pay online
    # AgriMart delivery: a small flat fee per order while the store is in testing (0 = free delivery).
    mart_delivery_fee_rupees: int = 10

    # --- ERP (vendor portal + admin web app) ---
    # Fernet key for secrets stored in the database (authenticator keys, later bank account numbers). Generate with:
    # python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"
    # Empty = derived from JWT_SECRET (development only). Changing it makes stored secrets unreadable.
    field_encryption_key: str = ""
    erp_web_base_url: str = "http://localhost:3000"  # links in invite emails point here
    # Separate admin website (e.g. https://admin.example.com): staff links (invites, password reset) point here and
    # the vendor site no longer shows the admin pages. Empty = one website for staff and vendors (erp_web_base_url).
    erp_admin_web_base_url: str = ""
    # Authenticator app (6-digit code) at login. Off for now while testing; production refuses to start without it.
    # Accounts that already set up the app are still asked for their code when this is off.
    erp_mfa_required: bool = False
    # Approve vendors as soon as they submit a complete application (no Super Admin review). On while testing;
    # production refuses to start with it on. Admins can still suspend a vendor afterwards.
    vendor_auto_approve: bool = True
    erp_access_token_ttl_minutes: int = 10
    erp_session_idle_minutes: int = 30  # logged out after this long without activity
    erp_session_max_hours: int = 12  # and after this long in any case
    erp_invite_ttl_hours: int = 72
    erp_password_reset_ttl_minutes: int = 30
    erp_password_reset_max_per_hour: int = 3  # reset emails per account
    erp_login_max_failures: int = 5  # wrong passwords or codes for one email before it is locked
    erp_login_lock_minutes: int = 15
    erp_login_max_attempts_per_ip: int = 30  # per lock window, across all emails

    # --- KYC and other private documents ---
    document_storage: str = "local"  # "local" (encrypted files on disk); "s3" is added with the AWS setup
    documents_dir: str = "storage/documents"  # local storage root; a Docker volume in the compose files
    document_max_mb: int = 10
    document_daily_upload_limit: int = 50  # per ERP account
    document_link_ttl_seconds: int = 300  # view links stop working after 5 minutes

    # --- Bot check on vendor sign-up (Cloudflare Turnstile); empty = off (laptop only) ---
    turnstile_secret_key: str = ""

    # --- "Continue with Google" for vendors (free). The OAuth client ID from Google Cloud; empty = button hidden ---
    google_client_id: str = ""

    # --- Vendor checks ---
    kyc_provider: str = "manual"  # paid GSTIN/PAN/bank verification; "manual" = Super Admin checks by hand
    ifsc_lookup_url: str = "https://ifsc.razorpay.com"  # free
    pincode_lookup_url: str = "https://api.postalpincode.in"  # free (India Post data)
    lookup_timeout_seconds: float = 5.0

    # --- Vendor catalog ---
    catalog_requires_approval: bool = False  # true: new and edited listings wait for Annadata before going live
    media_dir: str = "storage/media"  # public product photos; a Docker volume in the compose files
    media_max_mb: int = 5

    # --- Farmer-app ads ---
    # Vendors buying ads themselves in the vendor portal (Promote). Off: Annadata's team creates every ad in the admin
    # panel and records the payment collected offline, and vendors don't see Promote.
    vendor_self_promote: bool = False
    # Off (default): the admin who makes an ad can approve it too. On: a second admin must approve it.
    ads_two_person_approval: bool = False
    # News and success stories. Off (default): the admin who writes a post can approve it. On: a second admin must
    # approve every new post and every change to a live one.
    posts_two_person_approval: bool = False

    # --- Email ---
    email_provider: str = "console"  # "console" (dev: log only) | "resend" | "smtp"
    resend_api_key: str = ""
    # Without your own domain verified in Resend, only onboarding@resend.dev works (and only to your own address).
    email_from: str = "Annadata 360 <onboarding@resend.dev>"
    erp_email_verify_ttl_hours: int = 24
    # EMAIL_PROVIDER=smtp: e.g. Gmail (smtp.gmail.com, 587, the Gmail address, a 16-letter app password)
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_username: str = ""
    smtp_password: str = ""

    cors_origins: list[str] = ["*"]

    @field_validator("database_url")
    @classmethod
    def _psycopg_driver(cls, url: str) -> str:
        # Hosted Postgres (Render, Railway, Neon…) hands out postgres:// or postgresql:// URLs; SQLAlchemy needs
        # the driver named explicitly.
        for prefix in ("postgres://", "postgresql://"):
            if url.startswith(prefix):
                return "postgresql+psycopg://" + url[len(prefix) :]
        return url

    @property
    def is_production(self) -> bool:
        return self.app_env == "production"


@lru_cache
def get_settings() -> Settings:
    settings = Settings()
    if settings.is_production:
        if settings.jwt_secret == "change-me" or len(settings.jwt_secret) < 32:
            raise RuntimeError("JWT_SECRET must be set to at least 32 characters in production")
        if settings.otp_test_numbers:
            raise RuntimeError("OTP_TEST_NUMBERS must be empty in production")
        if settings.guest_login_enabled:
            raise RuntimeError("GUEST_LOGIN_ENABLED must be false in production")
        if settings.demo_password_login:
            raise RuntimeError("DEMO_PASSWORD_LOGIN must be false in production (farmers log in with SMS codes)")
        if settings.dev_show_passwords:
            raise RuntimeError("DEV_SHOW_PASSWORDS must be false in production (passwords are never readable)")
        if not settings.field_encryption_key:
            raise RuntimeError("FIELD_ENCRYPTION_KEY must be set in production")
        if not settings.turnstile_secret_key:
            raise RuntimeError("TURNSTILE_SECRET_KEY must be set in production (bot check on vendor sign-up)")
        if not settings.erp_mfa_required:
            raise RuntimeError("ERP_MFA_REQUIRED must be true in production (authenticator app at ERP login)")
        if settings.vendor_auto_approve:
            raise RuntimeError("VENDOR_AUTO_APPROVE must be false in production (vendor KYC is reviewed by a person)")
        if settings.ai_provider in ("fake", "gemini"):
            raise RuntimeError(f"AI_PROVIDER={settings.ai_provider} is for testing only, not production")
    return settings
