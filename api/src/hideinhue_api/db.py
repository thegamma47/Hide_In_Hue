from __future__ import annotations

from collections.abc import Iterator

from sqlalchemy import create_engine, inspect, text
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from .config import get_settings


class Base(DeclarativeBase):
    pass


_engine = None
_Session: sessionmaker | None = None


def normalize_url(url: str) -> str:
    """Hosts such as Render and Heroku hand out postgres:// or postgresql:// addresses;
    point those at the psycopg 3 driver this app installs."""
    for prefix in ("postgres://", "postgresql://"):
        if url.startswith(prefix):
            return "postgresql+psycopg://" + url[len(prefix) :]
    return url


def init_db(url: str | None = None) -> None:
    global _engine, _Session
    url = normalize_url(url or get_settings().database_url)
    kwargs = {"connect_args": {"check_same_thread": False}} if url.startswith("sqlite") else {"pool_pre_ping": True}
    _engine = create_engine(url, **kwargs)
    _Session = sessionmaker(_engine, expire_on_commit=False)
    from . import models  # noqa: F401  (register tables)

    Base.metadata.create_all(_engine)
    _add_missing_columns(_engine)


def _add_missing_columns(engine) -> None:
    """Add columns that newer versions introduced to tables an older version created.

    Only nullable or defaulted columns are ever added, so this is safe to run on
    every start. Anything bigger than that needs a real migration tool.
    """
    insp = inspect(engine)
    with engine.begin() as conn:
        for table in Base.metadata.sorted_tables:
            if not insp.has_table(table.name):
                continue
            have = {c["name"] for c in insp.get_columns(table.name)}
            for col in table.columns:
                if col.name in have:
                    continue
                ddl = col.type.compile(engine.dialect)
                default = " DEFAULT FALSE" if isinstance(col.default and col.default.arg, bool) else ""
                conn.execute(text(f'ALTER TABLE {table.name} ADD COLUMN "{col.name}" {ddl}{default}'))


def new_session() -> Session:
    if _Session is None:
        init_db()
    return _Session()


def get_db() -> Iterator[Session]:
    if _Session is None:
        init_db()
    with _Session() as session:
        yield session
