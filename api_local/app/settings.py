import math
import os


def _read_float_env(name: str, default: float, min_value: float) -> float:
    raw = os.getenv(name, "").strip()
    if not raw:
        return default
    try:
        value = float(raw)
    except ValueError:
        return default
    if value < min_value:
        return min_value
    return value


def _to_bytes(megabytes: float) -> int:
    return max(1, int(megabytes * 1024 * 1024))


def _to_base64_char_limit(max_bytes: int) -> int:
    return int(math.ceil(max_bytes / 3) * 4)


# Defaults chosen to support vendor pricing uploads while protecting local memory.
MAX_EXCEL_MB = _read_float_env("LIGHTNINGBID_MAX_EXCEL_MB", default=15.0, min_value=1.0)

MAX_EXCEL_BYTES = _to_bytes(MAX_EXCEL_MB)

# Pydantic max_length limits for base64 string fields.
MAX_EXCEL_BASE64_CHARS = _to_base64_char_limit(MAX_EXCEL_BYTES)


def _read_csv_env(name: str, default: list[str]) -> list[str]:
    raw = os.getenv(name, "").strip()
    if not raw:
        return default
    return [value.strip().rstrip("/") for value in raw.split(",") if value.strip()]


def _read_bool_env(name: str, default: bool = False) -> bool:
    raw = os.getenv(name)
    if raw is None:
        return default
    return raw.strip().lower() in {"1", "true", "yes", "on"}


# Set BIDMOTIVE_CORS_ORIGINS to the comma-separated public web origins before deployment.
# Credentials remain enabled, so use explicit origins rather than a wildcard.
CORS_ORIGINS = _read_csv_env(
    "BIDMOTIVE_CORS_ORIGINS",
    default=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ],
)

# Launch-scope feature gates. The implementation remains in the repository, but
# these risky/local-only surfaces are unavailable unless an operator explicitly
# opts in. Do not enable them on a public SaaS deployment.
ALLOW_SERVER_FILE_PATHS = _read_bool_env("BIDMOTIVE_ALLOW_SERVER_FILE_PATHS", default=False)
