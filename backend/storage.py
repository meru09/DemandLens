"""
Object and local filesystem storage abstraction for DemandLens.

Supports:
- Local filesystem storage (default for local SQLite development)
- Cloudflare R2 (S3-compatible object storage) when STORAGE_BACKEND=r2
- Neon Object Storage (S3-compatible, path-style) when STORAGE_BACKEND=neon

Legacy local filesystem paths (any reference without ``r2://`` or ``neon://``)
are always handled on the local filesystem and are never interpreted as remote keys.
"""

from __future__ import annotations

from contextlib import contextmanager
import logging
import os
from pathlib import Path
import shutil
import tempfile
from typing import BinaryIO, Iterator
from uuid import uuid4


logger = logging.getLogger(__name__)

R2_URI_PREFIX = "r2://"
NEON_URI_PREFIX = "neon://"
CHUNK_SIZE = 1024 * 1024  # 1 MB


class StorageError(Exception):
    """Base exception for storage operations."""


class StorageNotFoundError(StorageError):
    """Raised when a requested local file or R2 object does not exist."""


class StorageAuthError(StorageError):
    """Raised when R2 rejects credentials or permissions."""


class StorageNetworkError(StorageError):
    """Raised when R2 cannot be reached due to network or timeout errors."""


class StorageConfigurationError(StorageError):
    """Raised when R2 storage is selected or referenced without valid config."""


def get_storage_backend() -> str:
    """Return the active storage backend ('local', 'r2', or 'neon')."""
    backend = (os.getenv("STORAGE_BACKEND") or "local").strip().lower()
    if backend not in {"local", "r2", "neon"}:
        raise StorageConfigurationError(
            f"Unsupported STORAGE_BACKEND '{backend}'. Expected 'local', 'r2', or 'neon'."
        )
    return backend


def is_r2_reference(ref: str) -> bool:
    """Return True only when the stored reference is an explicit R2 URI."""
    return isinstance(ref, str) and ref.startswith(R2_URI_PREFIX)


def is_neon_reference(ref: str) -> bool:
    """Return True only when the stored reference is an explicit Neon Object Storage URI."""
    return isinstance(ref, str) and ref.startswith(NEON_URI_PREFIX)


def is_remote_reference(ref: str) -> bool:
    """Return True when the reference targets either R2 or Neon Object Storage."""
    return is_r2_reference(ref) or is_neon_reference(ref)


def extract_object_key(ref: str) -> str:
    """Extract and validate a server-generated object key from a remote URI."""
    if is_r2_reference(ref):
        key = ref[len(R2_URI_PREFIX):].lstrip("/")
    elif is_neon_reference(ref):
        key = ref[len(NEON_URI_PREFIX):].lstrip("/")
    else:
        raise StorageConfigurationError("Reference is not a remote storage URI.")

    if not key or ".." in Path(key).parts:
        raise StorageConfigurationError("Invalid object storage key.")
    return key


def extract_r2_key(ref: str) -> str:
    """Backward-compatible wrapper for extracting an R2 object key."""
    if not is_r2_reference(ref):
        raise StorageConfigurationError("Reference is not an R2 URI.")
    return extract_object_key(ref)


def build_upload_key(business_id: int, extension: str) -> str:
    """Generate a tenant-scoped object key for a raw uploaded dataset."""
    clean_ext = extension.lower() if extension.startswith(".") else f".{extension.lower()}"
    return f"uploads/business_{business_id}/{uuid4().hex}{clean_ext}"


def build_processed_key(business_id: int, dataset_id: int) -> str:
    """Generate a tenant-scoped object key for a processed weekly-sales CSV."""
    return f"processed/business_{business_id}/dataset_{dataset_id}_{uuid4().hex}.csv"


def _get_r2_config() -> tuple[str, str, str, str]:
    account_id = (os.getenv("R2_ACCOUNT_ID") or "").strip()
    access_key = (os.getenv("R2_ACCESS_KEY_ID") or "").strip()
    secret_key = (os.getenv("R2_SECRET_ACCESS_KEY") or "").strip()
    bucket_name = (os.getenv("R2_BUCKET_NAME") or "").strip()

    missing = [
        name
        for name, value in (
            ("R2_ACCOUNT_ID", account_id),
            ("R2_ACCESS_KEY_ID", access_key),
            ("R2_SECRET_ACCESS_KEY", secret_key),
            ("R2_BUCKET_NAME", bucket_name),
        )
        if not value
    ]
    if missing:
        raise StorageConfigurationError(
            f"Missing required Cloudflare R2 configuration: {', '.join(missing)}."
        )
    return account_id, access_key, secret_key, bucket_name


def _create_r2_client():
    account_id, access_key, secret_key, bucket_name = _get_r2_config()
    try:
        import boto3
        from botocore.config import Config
    except ImportError as exc:
        raise StorageConfigurationError(
            "boto3 is required when STORAGE_BACKEND=r2 or reading r2:// objects."
        ) from exc

    endpoint_url = f"https://{account_id}.r2.cloudflarestorage.com"
    client = boto3.client(
        "s3",
        endpoint_url=endpoint_url,
        aws_access_key_id=access_key,
        aws_secret_access_key=secret_key,
        region_name="auto",
        config=Config(
            signature_version="s3v4",
            connect_timeout=10,
            read_timeout=30,
            retries={"max_attempts": 2, "mode": "standard"},
        ),
    )
    return client, bucket_name


def _get_neon_config() -> tuple[str, str, str, str, str]:
    endpoint_url = (os.getenv("AWS_ENDPOINT_URL_S3") or "").strip()
    access_key = (os.getenv("AWS_ACCESS_KEY_ID") or "").strip()
    secret_key = (os.getenv("AWS_SECRET_ACCESS_KEY") or "").strip()
    region = (os.getenv("AWS_REGION") or "").strip()
    bucket_name = (os.getenv("NEON_STORAGE_BUCKET") or "").strip()

    missing = [
        name
        for name, value in (
            ("AWS_ENDPOINT_URL_S3", endpoint_url),
            ("AWS_ACCESS_KEY_ID", access_key),
            ("AWS_SECRET_ACCESS_KEY", secret_key),
            ("AWS_REGION", region),
            ("NEON_STORAGE_BUCKET", bucket_name),
        )
        if not value
    ]
    if missing:
        raise StorageConfigurationError(
            f"Missing required Neon Object Storage configuration: {', '.join(missing)}."
        )
    return endpoint_url, access_key, secret_key, region, bucket_name


def _create_neon_client():
    endpoint_url, access_key, secret_key, region, bucket_name = _get_neon_config()
    try:
        import boto3
        from botocore.config import Config
    except ImportError as exc:
        raise StorageConfigurationError(
            "boto3 is required when STORAGE_BACKEND=neon or reading neon:// objects."
        ) from exc

    client = boto3.client(
        "s3",
        endpoint_url=endpoint_url,
        aws_access_key_id=access_key,
        aws_secret_access_key=secret_key,
        region_name=region,
        config=Config(
            signature_version="s3v4",
            s3={"addressing_style": "path"},
            connect_timeout=10,
            read_timeout=30,
            retries={"max_attempts": 2, "mode": "standard"},
        ),
    )
    return client, bucket_name


def _get_remote_client_for_ref(ref: str):
    if is_neon_reference(ref):
        return _create_neon_client(), "Neon Object Storage"
    if is_r2_reference(ref):
        return _create_r2_client(), "Cloudflare R2"
    raise StorageConfigurationError("Reference is not a remote storage URI.")


def _translate_r2_exception(
    exc: Exception,
    action: str,
    provider_label: str = "Cloudflare R2",
) -> StorageError:
    """Classify S3/R2/Neon client errors into auth, not-found, network, or generic errors."""
    if isinstance(exc, StorageError):
        return exc

    try:
        from botocore.exceptions import (
            ClientError,
            ConnectTimeoutError,
            EndpointConnectionError,
            NoCredentialsError,
            PartialCredentialsError,
            ReadTimeoutError,
        )
    except ImportError:
        return StorageError(f"Storage {action} failed: {exc}")

    if isinstance(exc, (NoCredentialsError, PartialCredentialsError)):
        return StorageAuthError(f"{provider_label} credentials are missing or incomplete.")

    if isinstance(
        exc,
        (EndpointConnectionError, ConnectTimeoutError, ReadTimeoutError, ConnectionError, TimeoutError),
    ):
        return StorageNetworkError(f"{provider_label} network error during {action}.")

    if isinstance(exc, ClientError):
        error_info = exc.response.get("Error", {})
        code = str(error_info.get("Code", ""))
        status_code = exc.response.get("ResponseMetadata", {}).get("HTTPStatusCode")

        if code in {"NoSuchKey", "404", "NotFound"} or status_code == 404:
            return StorageNotFoundError(f"Dataset object not found in {provider_label}.")
        if (
            code in {"AccessDenied", "InvalidAccessKeyId", "SignatureDoesNotMatch", "403", "401"}
            or status_code in {401, 403}
        ):
            return StorageAuthError(f"{provider_label} authentication or permission denied.")
        return StorageError(f"{provider_label} {action} failed (HTTP {status_code or code}).")

    return StorageError(f"Storage {action} failed.")


def save_upload_fileobj(
    *,
    business_id: int,
    extension: str,
    fileobj: BinaryIO,
    local_upload_dir: Path,
    content_type: str | None = None,
) -> str:
    """Stream an uploaded dataset file to the active storage backend and return its reference."""
    backend = get_storage_backend()
    fileobj.seek(0)

    if backend in {"r2", "neon"}:
        if backend == "neon":
            client, bucket_name = _create_neon_client()
            prefix = NEON_URI_PREFIX
            provider_label = "Neon Object Storage"
        else:
            client, bucket_name = _create_r2_client()
            prefix = R2_URI_PREFIX
            provider_label = "Cloudflare R2"

        key = build_upload_key(business_id, extension)
        extra_args = {"ContentType": content_type} if content_type else None
        try:
            if extra_args:
                client.upload_fileobj(fileobj, bucket_name, key, ExtraArgs=extra_args)
            else:
                client.upload_fileobj(fileobj, bucket_name, key)
        except Exception as exc:
            logger.warning("%s upload failed for business_id=%s key=%s", provider_label, business_id, key)
            raise _translate_r2_exception(exc, "upload", provider_label) from exc
        return f"{prefix}{key}"

    local_upload_dir.mkdir(parents=True, exist_ok=True)
    business_directory = local_upload_dir / f"business_{business_id}"
    business_directory.mkdir(parents=True, exist_ok=True)

    clean_ext = extension.lower() if extension.startswith(".") else f".{extension.lower()}"
    destination = business_directory / f"{uuid4().hex}{clean_ext}"
    temp_destination = destination.with_suffix(f"{clean_ext}.tmp")

    try:
        with temp_destination.open("wb") as out_file:
            while chunk := fileobj.read(CHUNK_SIZE):
                out_file.write(chunk)
        temp_destination.replace(destination)
    except Exception:
        temp_destination.unlink(missing_ok=True)
        raise

    return str(destination)


def save_processed_file(
    *,
    business_id: int,
    dataset_id: int,
    local_source_path: Path,
    local_processed_dir: Path,
) -> str:
    """Persist a processed weekly-sales CSV file to the active backend and return its reference."""
    backend = get_storage_backend()

    if backend in {"r2", "neon"}:
        if backend == "neon":
            client, bucket_name = _create_neon_client()
            prefix = NEON_URI_PREFIX
            provider_label = "Neon Object Storage"
        else:
            client, bucket_name = _create_r2_client()
            prefix = R2_URI_PREFIX
            provider_label = "Cloudflare R2"

        key = build_processed_key(business_id, dataset_id)
        try:
            client.upload_file(
                str(local_source_path),
                bucket_name,
                key,
                ExtraArgs={"ContentType": "text/csv"},
            )
        except Exception as exc:
            logger.warning(
                "%s processed upload failed for business_id=%s dataset_id=%s",
                provider_label,
                business_id,
                dataset_id,
            )
            raise _translate_r2_exception(exc, "processed upload", provider_label) from exc
        return f"{prefix}{key}"

    business_directory = local_processed_dir / f"business_{business_id}"
    business_directory.mkdir(parents=True, exist_ok=True)
    output_path = business_directory / f"dataset_{dataset_id}_{uuid4().hex}.csv"
    temp_output = output_path.with_suffix(".tmp")

    try:
        shutil.copyfile(local_source_path, temp_output)
        temp_output.replace(output_path)
    except Exception:
        temp_output.unlink(missing_ok=True)
        raise

    return str(output_path)


def exists(ref: str) -> bool:
    """Return True if the local file or remote object exists."""
    if not ref:
        return False

    if is_remote_reference(ref):
        key = extract_object_key(ref)
        (client, bucket_name), provider_label = _get_remote_client_for_ref(ref)
        try:
            client.head_object(Bucket=bucket_name, Key=key)
            return True
        except Exception as exc:
            translated = _translate_r2_exception(exc, "head", provider_label)
            if isinstance(translated, StorageNotFoundError):
                return False
            raise translated from exc

    return Path(ref).is_file()


@contextmanager
def open_local_copy(ref: str) -> Iterator[Path]:
    """Yield a readable local Path for either a local file or a temporary remote download."""
    if not ref:
        raise StorageNotFoundError("Storage reference is empty.")

    if not is_remote_reference(ref):
        local_path = Path(ref)
        if not local_path.is_file():
            raise StorageNotFoundError("Local dataset file not found.")
        yield local_path
        return

    key = extract_object_key(ref)
    (client, bucket_name), provider_label = _get_remote_client_for_ref(ref)
    suffix = Path(key).suffix or ".tmp"
    tmp_file = tempfile.NamedTemporaryFile(suffix=suffix, delete=False)
    tmp_path = Path(tmp_file.name)
    tmp_file.close()

    try:
        try:
            client.download_file(bucket_name, key, str(tmp_path))
        except Exception as exc:
            if isinstance(exc, StorageError):
                raise
            raise _translate_r2_exception(exc, "download", provider_label) from exc

        yield tmp_path
    finally:
        tmp_path.unlink(missing_ok=True)


def delete_object(ref: str) -> None:
    """Delete a local file or remote object safely, ignoring missing files."""
    if not ref:
        return

    if is_remote_reference(ref):
        key = extract_object_key(ref)
        (client, bucket_name), provider_label = _get_remote_client_for_ref(ref)
        try:
            client.delete_object(Bucket=bucket_name, Key=key)
        except Exception as exc:
            translated = _translate_r2_exception(exc, "delete", provider_label)
            if isinstance(translated, StorageNotFoundError):
                return
            raise translated from exc
        return

    local_path = Path(ref)
    if local_path.is_file():
        local_path.unlink(missing_ok=True)
