"""Runtime configuration.

Everything is environment-driven. The one value that must match the hackathon
workspace is TEAM_PREFIX: every Kafka topic and consumer group we create is
namespaced with it, as the Configure 2026 rules require.
"""
from __future__ import annotations

import os
from pathlib import Path
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parents[2]
load_dotenv(BASE_DIR / ".env")
load_dotenv(BASE_DIR.parent / ".env")


def _bool(name: str, default: bool = False) -> bool:
    return os.getenv(name, str(default)).strip().lower() in {"1", "true", "yes", "on"}


class Settings:
    # --- core ---
    app_name: str = "SAFAR SYNC API"
    version: str = "1.0.0"
    secret_key: str = os.getenv("SECRET_KEY", "safar-sync-dev-secret-change-me")
    jwt_alg: str = "HS256"
    jwt_ttl_hours: int = int(os.getenv("JWT_TTL_HOURS", "24"))
    cors_origins: list[str] = os.getenv(
        "CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173,http://localhost:3000"
    ).split(",")

    # --- database ---
    database_url: str = os.getenv("DATABASE_URL", f"sqlite:///{BASE_DIR / 'safar.db'}")
    seed_on_start: bool = _bool("SEED_ON_START", True)

    # --- kafka / condense ---
    # Namespacing required by the hackathon: "<team-prefix>.<topic>"
    team_prefix: str = os.getenv("TEAM_PREFIX", "safar-sync")
    kafka_bootstrap: str = os.getenv("KAFKA_BOOTSTRAP_SERVERS", "")
    kafka_security_protocol: str = os.getenv("KAFKA_SECURITY_PROTOCOL", "SASL_SSL")
    kafka_sasl_mechanism: str = os.getenv("KAFKA_SASL_MECHANISM", "SCRAM-SHA-512")
    kafka_sasl_username: str = os.getenv("KAFKA_SASL_USERNAME", "")
    kafka_sasl_password: str = os.getenv("KAFKA_SASL_PASSWORD", "")

    # "condense" = publish to Kafka and let the Condense pipeline process it.
    # "local"    = dev fallback that runs the identical transform logic in-process.
    pipeline_mode: str = os.getenv("PIPELINE_MODE", "local").strip().lower()
    # Where Condense's HTTP output connector delivers processed alerts.
    pipeline_callback_url: str = os.getenv(
        "PIPELINE_CALLBACK_URL", "http://127.0.0.1:8000/api/pipeline/callback"
    )
    # Optional shared secret checked against the X-Pipeline-Secret header.
    pipeline_callback_secret: str = os.getenv("PIPELINE_CALLBACK_SECRET", "").strip()
    # The backend also consumes the processed topic directly as a second reader.
    consume_processed: bool = _bool("CONSUME_PROCESSED", False)

    def _ns(self, name: str) -> str:
        p = self.team_prefix
        if p.endswith(("_", ".", "-")):
            return f"{p}{name}"
        return f"{p}.{name}"

    @property
    def topics(self) -> dict[str, str]:
        return {
            "raw": self._ns("events-raw"),
            "enriched": self._ns("events-enriched"),
            "alerts": self._ns("route-alerts"),
            "sos": self._ns("sos-alerts"),
            "dlq": self._ns("events-dlq"),
            "telemetry": self._ns("telemetry"),
        }

    @property
    def consumer_group(self) -> str:
        return self._ns("backend")

    @property
    def use_kafka(self) -> bool:
        return self.pipeline_mode == "condense" and bool(self.kafka_bootstrap)


settings = Settings()
