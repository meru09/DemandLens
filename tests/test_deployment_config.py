from pathlib import Path

from backend.business import PROJECT_ROOT, resolve_upload_dir
from backend.database import DEFAULT_DATABASE_URL, normalize_database_url
from backend.main import get_allowed_origin_regex, get_allowed_origins


def test_allowed_origins_defaults_and_env_parsing(monkeypatch):
    monkeypatch.delenv("ALLOWED_ORIGINS", raising=False)
    monkeypatch.delenv("FRONTEND_URL", raising=False)
    monkeypatch.delenv("ALLOWED_ORIGIN_REGEX", raising=False)

    assert get_allowed_origins() == [
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    ]
    assert get_allowed_origin_regex() is None

    monkeypatch.setenv(
        "ALLOWED_ORIGINS",
        " https://demandlens.vercel.app/ , https://demandlens.vercel.app , http://localhost:3000/ ",
    )
    monkeypatch.setenv("FRONTEND_URL", "https://app.demandlens.io/")
    monkeypatch.setenv("ALLOWED_ORIGIN_REGEX", r" https://demandlens-.*\.vercel\.app ")

    assert get_allowed_origins() == [
        "https://demandlens.vercel.app",
        "http://localhost:3000",
        "https://app.demandlens.io",
    ]
    assert get_allowed_origin_regex() == r"https://demandlens-.*\.vercel\.app"


def test_normalize_database_url_preserves_neon_params():
    assert normalize_database_url(None) == DEFAULT_DATABASE_URL
    assert normalize_database_url("   ") == DEFAULT_DATABASE_URL

    neon_postgres = (
        "postgres://user:pass@ep-cool-sky-123456-pooler.us-east-2.aws.neon.tech/"
        "neondb?sslmode=require&channel_binding=require"
    )
    assert normalize_database_url(neon_postgres) == (
        "postgresql+psycopg://user:pass@ep-cool-sky-123456-pooler.us-east-2.aws.neon.tech/"
        "neondb?sslmode=require&channel_binding=require"
    )

    postgresql_url = (
        "postgresql://user:pass@ep-cool-sky-123456-pooler.us-east-2.aws.neon.tech/"
        "neondb?sslmode=require"
    )
    assert normalize_database_url(postgresql_url) == (
        "postgresql+psycopg://user:pass@ep-cool-sky-123456-pooler.us-east-2.aws.neon.tech/"
        "neondb?sslmode=require"
    )

    already_psycopg = "postgresql+psycopg://user:pass@localhost:5432/demandlens"
    assert normalize_database_url(already_psycopg) == already_psycopg


def test_resolve_upload_dir_default_and_override(monkeypatch, tmp_path):
    monkeypatch.delenv("UPLOAD_DIR", raising=False)
    assert resolve_upload_dir() == (PROJECT_ROOT / "data" / "uploads").resolve()

    custom_dir = tmp_path / "ephemeral_uploads"
    monkeypatch.setenv("UPLOAD_DIR", str(custom_dir))
    assert resolve_upload_dir() == Path(custom_dir).resolve()
