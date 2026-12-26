"""Where stego images live: a local folder in development; S3-compatible storage or the
database itself in production (the database suits hosts whose disk is wiped on restart)."""

from __future__ import annotations

import re
from pathlib import Path
from typing import Protocol

from .config import get_settings

_KEY = re.compile(r"^[a-f0-9-]{36}\.png$")


class Storage(Protocol):
    def put(self, key: str, data: bytes) -> None: ...
    def get(self, key: str) -> bytes: ...
    def delete(self, key: str) -> None: ...


def _check(key: str) -> str:
    if not _KEY.match(key):
        raise ValueError("Bad storage key.")
    return key


class LocalStorage:
    def __init__(self, root: str) -> None:
        self.root = Path(root)
        self.root.mkdir(parents=True, exist_ok=True)

    def put(self, key, data):
        (self.root / _check(key)).write_bytes(data)

    def get(self, key):
        return (self.root / _check(key)).read_bytes()

    def delete(self, key):
        (self.root / _check(key)).unlink(missing_ok=True)


class S3Storage:
    def __init__(self, bucket: str, endpoint_url: str | None = None) -> None:
        import boto3

        self.bucket = bucket
        self.client = boto3.client("s3", endpoint_url=endpoint_url)

    def put(self, key, data):
        self.client.put_object(Bucket=self.bucket, Key=_check(key), Body=data, ContentType="image/png")

    def get(self, key):
        return self.client.get_object(Bucket=self.bucket, Key=_check(key))["Body"].read()

    def delete(self, key):
        self.client.delete_object(Bucket=self.bucket, Key=_check(key))


class DatabaseStorage:
    def put(self, key, data):
        from .db import new_session
        from .models import StoredImage

        with new_session() as db:
            db.merge(StoredImage(key=_check(key), data=data))
            db.commit()

    def get(self, key):
        from .db import new_session
        from .models import StoredImage

        with new_session() as db:
            row = db.get(StoredImage, _check(key))
            if row is None:
                raise FileNotFoundError(key)
            return row.data

    def delete(self, key):
        from .db import new_session
        from .models import StoredImage

        with new_session() as db:
            row = db.get(StoredImage, _check(key))
            if row is not None:
                db.delete(row)
                db.commit()


_storage: Storage | None = None


def get_storage() -> Storage:
    global _storage
    if _storage is None:
        s = get_settings()
        if s.storage_backend == "s3":
            _storage = S3Storage(s.s3_bucket, s.s3_endpoint_url)
        elif s.storage_backend == "database":
            _storage = DatabaseStorage()
        else:
            _storage = LocalStorage(s.storage_dir)
    return _storage


def set_storage(storage: Storage | None) -> None:
    global _storage
    _storage = storage
