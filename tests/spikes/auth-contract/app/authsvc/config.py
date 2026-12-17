"""Auth service settings (spike). Production values come from environment/secret store, never the repo."""
from dataclasses import dataclass


@dataclass
class Settings:
    issuer: str = "isolutions-auth"
    core_audience: str = "isolutions-core"
    access_ttl: int = 300                  # D11: five-minute access tokens
    idle_seconds: int = 900                # mandatory 15-minute inactivity logout
    touch_throttle: int = 60               # at most one activity write per session per minute
    refresh_grace: int = 10                # concurrent-refresh window
    absolute_session: int = 12 * 3600      # PROPOSED (D13): one working day, then sign in again
    login_limit: int = 5                   # attempts per username + IP per window
    login_window: int = 60
    db_dsn: str = ""
    valkey_url: str = "redis://127.0.0.1:63799/0"
    core_url: str = "http://core"
    service_token: str = ""                # spike: static secret; production: per-service credential
    refresh_secret: bytes = b""            # derives concurrent-refresh successors (HMAC)


settings = Settings()
