from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    app_name: str = "Automotive Garage OS API"
    app_version: str = "0.2.0"
    rp_id: str = "localhost"
    rp_origin: str = "http://localhost:8443"
    smtp_host: str = ""
    smtp_port: int = 465
    smtp_user: str = ""
    smtp_password: str = ""
    smtp_from: str = ""
    resend_api_key: str = ""
    email_from: str = ""
    whatsapp_from: str = ""
    sms_from: str = ""
    twilio_sid: str = ""
    twilio_token: str = ""
    seed_demo: bool = False
    secret_key: str
    database_url: str
    cors_origins: list[str] = [
        "http://localhost:8443",
        "http://127.0.0.1:8443",
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ]

    model_config = SettingsConfigDict(env_file=Path(__file__).resolve().parents[2] / ".env", env_file_encoding="utf-8", extra="ignore")


settings = Settings()
