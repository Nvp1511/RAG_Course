import os
from pathlib import Path
from tempfile import NamedTemporaryFile

import boto3
from botocore.config import Config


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


def get_r2_client():
    if not is_r2_configured():
        raise RuntimeError("R2 hasn't been configured.")

    return boto3.client(
        "s3",
        endpoint_url=os.environ["R2_ENDPOINT_URL"],
        aws_access_key_id=os.environ["R2_ACCESS_KEY_ID"],
        aws_secret_access_key=os.environ["R2_SECRET_ACCESS_KEY"],
        region_name=os.getenv("R2_REGION", "auto"),
        config=Config(signature_version="s3v4"),
    )


def upload_to_r2(key: str, content: bytes, content_type: str) -> str:
    get_r2_client().put_object(
        Bucket=os.environ["R2_BUCKET_NAME"],
        Key=key,
        Body=content,
        ContentType=content_type,
    )
    return key


def download_from_r2(key: str) -> bytes:
    response = get_r2_client().get_object(
        Bucket=os.environ["R2_BUCKET_NAME"],
        Key=key,
    )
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
