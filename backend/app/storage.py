import logging
import os
from functools import lru_cache
from pathlib import Path
from tempfile import NamedTemporaryFile

import boto3
from botocore.config import Config

logger = logging.getLogger(__name__)

R2_CACHE_DIR = Path("uploads") / "cache"


def is_r2_configured() -> bool:
    return all(
        os.getenv(name)
        for name in (
            "R2_ACCOUNT_ID",
            "R2_ACCESS_KEY_ID",
            "R2_SECRET_ACCESS_KEY",
            "R2_BUCKET_NAME",
            "R2_ENDPOINT_URL",
        )
    )


@lru_cache(maxsize=2)
def _build_r2_client(
    endpoint_url: str,
    access_key_id: str,
    secret_access_key: str,
    region_name: str,
):
    return boto3.client(
        "s3",
        endpoint_url=endpoint_url,
        aws_access_key_id=access_key_id,
        aws_secret_access_key=secret_access_key,
        region_name=region_name,
        config=Config(signature_version="s3v4", max_pool_connections=16),
    )


def get_r2_client():
    if not is_r2_configured():
        raise RuntimeError("R2 hasn't been configured.")

    return _build_r2_client(
        os.environ["R2_ENDPOINT_URL"],
        os.environ["R2_ACCESS_KEY_ID"],
        os.environ["R2_SECRET_ACCESS_KEY"],
        os.getenv("R2_REGION", "auto"),
    )


def r2_cache_path(key: str) -> Path:
    return R2_CACHE_DIR / Path(key).name


def write_r2_cache(key: str, content: bytes) -> Path | None:
    """Lưu tạm bản vừa upload lên R2 để lượt index ngay sau đó đọc thẳng từ đĩa local."""
    try:
        R2_CACHE_DIR.mkdir(parents=True, exist_ok=True)
        path = r2_cache_path(key)
        path.write_bytes(content)
        return path
    except OSError as err:
        logger.warning("Không ghi được cache tạm cho %s: %s", key, err)
        return None


def get_r2_cache_path(key: str) -> Path | None:
    path = r2_cache_path(key)
    return path if path.is_file() else None


def clear_r2_cache(key: str) -> None:
    try:
        r2_cache_path(key).unlink(missing_ok=True)
    except OSError:
        pass


def upload_to_r2(key: str, content: bytes, content_type: str) -> str:
    get_r2_client().put_object(
        Bucket=os.environ["R2_BUCKET_NAME"],
        Key=key,
        Body=content,
        ContentType=content_type,
    )
    return key


def download_from_r2(key: str) -> bytes:
    client = get_r2_client()
    try:
        response = client.get_object(
            Bucket=os.environ["R2_BUCKET_NAME"],
            Key=key,
        )
    except client.exceptions.NoSuchKey as err:
        raise FileNotFoundError(key) from err
    return response["Body"].read()


def download_r2_to_temp(key: str, filename: str) -> Path:
    suffix = Path(filename).suffix
    with NamedTemporaryFile(delete=False, suffix=suffix) as temp_file:
        temp_file.write(download_from_r2(key))
        return Path(temp_file.name)


def delete_from_r2(key: str) -> None:
    get_r2_client().delete_object(
        Bucket=os.environ["R2_BUCKET_NAME"],
        Key=key,
    )


def delete_stored_file(filepath: str) -> None:
    """
    Xóa file gốc của tài liệu đã xóa khỏi DB. Lỗi ở bước này chỉ để lại file thừa
    nên được ghi log thay vì làm hỏng yêu cầu.
    """
    try:
        if filepath.startswith("courses/"):
            clear_r2_cache(filepath)
        if is_r2_configured() and filepath.startswith("courses/"):
            delete_from_r2(filepath)
        else:
            Path(filepath).unlink(missing_ok=True)
    except Exception:
        logger.exception("Không xóa được file lưu trữ %s", filepath)
