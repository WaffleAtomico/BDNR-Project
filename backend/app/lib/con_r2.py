"""
Connection to R2 (Amazon S3-compatible storage) for image uploads.


Credits on https://www.youtube.com/watch?v=QApVxe_JJhA
"""
import uuid
from datetime import datetime
from functools import wraps

import boto3
from app.lib.config import settings
from app.logger.logger import Logger
from fastapi import HTTPException, UploadFile

log = Logger()

ALLOWED_EXTENSIONS = {'png', 'jpg', 'jpeg', 'gif'}
EXT_BY_CONTENT_TYPE = {'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif'}
MAX_FILE_SIZE_MB = 5
PRESIGNED_URL_EXPIRES = 604800  # R2 allows up to 7 days


class R2Connection:
    def __init__(self):
        if not all([settings.R2_ACCESS_KEY_ID,
                    settings.R2_SECRET_ACCESS_KEY,
                    settings.R2_ENDPOINT_URL,
                    settings.R2_BUCKET_NAME,
                    settings.R2_ACCOUNT_ID]):
            log.error("R2 configuration is incomplete. Please check your environment variables.")
            raise ValueError("R2 configuration is incomplete. Please check your environment variables.")

        self.bucket_name = settings.R2_BUCKET_NAME
        self.account_id = settings.R2_ACCOUNT_ID
        self.endpoint_url = settings.R2_ENDPOINT_URL

        self.s3_client = boto3.client(
            "s3",
            aws_access_key_id=settings.R2_ACCESS_KEY_ID,
            aws_secret_access_key=settings.R2_SECRET_ACCESS_KEY,
            endpoint_url=settings.R2_ENDPOINT_URL,
            region_name="auto"
        )

    def validate_connection(func):
        @wraps(func)
        def wrapper(self, *args, **kwargs):
            if not hasattr(self, 's3_client') or self.s3_client is None:
                log.error("R2 connection is not initialized.")
                raise HTTPException(status_code=500, detail="R2 connection is not initialized.")
            return func(self, *args, **kwargs)
        return wrapper

    def _validate_file(self, file: UploadFile):
        ext = file.filename.split(".")[-1].lower() if file.filename else ""
        if ext not in ALLOWED_EXTENSIONS and file.content_type not in [f"image/{e}" for e in ALLOWED_EXTENSIONS]:
            log.error(f"Invalid file type: {file.filename}")
            raise HTTPException(status_code=400, detail="Invalid file type. Only PNG, JPG, JPEG, and GIF are allowed.")

        file.file.seek(0, 2)
        file_size_mb = file.file.tell() / (1024 * 1024)
        file.file.seek(0)

        if file_size_mb > MAX_FILE_SIZE_MB:
            log.error(f"File size exceeds limit: {file_size_mb} MB")
            raise HTTPException(status_code=400, detail="File size exceeds limit (Max 5MB)")

    def _generate_unique_filename(self, original_filename: str, content_type: str, folder: str) -> str:
        timestamp = datetime.now().strftime("%Y%m%d%H%M%S")
        unique_id = str(uuid.uuid4())[:8]
        ext = original_filename.split(".")[-1].lower() if original_filename else ""
        if ext not in ALLOWED_EXTENSIONS:
            ext = EXT_BY_CONTENT_TYPE.get(content_type, "png")
        filename = f"{timestamp}_{unique_id}.{ext}"
        return f"{folder.strip('/')}/{filename}"

    def get_file_url(self, object_name: str) -> str:
        """Public URL when the bucket exposes one, otherwise a 7-day presigned URL."""
        try:
            if settings.R2_PUBLIC_URL:
                url = f"{settings.R2_PUBLIC_URL.rstrip('/')}/{object_name}"
            else:
                url = self.s3_client.generate_presigned_url(
                    "get_object",
                    Params={"Bucket": self.bucket_name, "Key": object_name},
                    ExpiresIn=PRESIGNED_URL_EXPIRES,
                )
            log.info(f"Generated URL for {object_name}")
            return url
        except Exception as e:
            log.error(f"Error generating file URL: {e}")
            raise HTTPException(status_code=500, detail="Error generating file URL")

    @validate_connection
    async def upload_image(self, file: UploadFile, folder: str = "images") -> dict:
        try:
            self._validate_file(file)

            file_content = await file.read()
            object_name = self._generate_unique_filename(file.filename, file.content_type, folder)

            metadata = {
                "original_name": file.filename,
                "upload_date": datetime.now().isoformat()
            }

            self.s3_client.put_object(
                Bucket=self.bucket_name,
                Key=object_name,
                Body=file_content,
                ContentType=file.content_type,
                Metadata=metadata
            )

            log.info(f"Image {file.filename} uploaded to {object_name} in bucket {self.bucket_name}.")

            return {
                "key": object_name,
                "url": self.get_file_url(object_name),
                "filename": file.filename,
                "content_type": file.content_type,
            }

        except HTTPException as e:
            log.error(f"HTTPException during upload: {e.detail}")
            raise e
        except Exception as e:
            log.error(f"Error uploading image: {e}")
            raise HTTPException(status_code=500, detail="Internal server error during upload")

    @validate_connection
    def list_images(self, prefix: str = "images", limit: int = 20) -> list:
        try:
            response = self.s3_client.list_objects_v2(
                Bucket=self.bucket_name, Prefix=prefix.strip("/"), MaxKeys=limit
            )
            return [
                {
                    "key": obj["Key"],
                    "url": self.get_file_url(obj["Key"]),
                    "size": obj["Size"],
                    "last_modified": obj["LastModified"].isoformat(),
                }
                for obj in response.get("Contents", [])
            ]
        except Exception as e:
            log.error(f"Error listing images: {e}")
            raise HTTPException(status_code=500, detail="Error listing images")

    @validate_connection
    def delete_file(self, object_name: str):
        try:
            self.s3_client.delete_object(Bucket=self.bucket_name, Key=object_name)
            log.info(f"File {object_name} deleted from bucket {self.bucket_name}.")
        except Exception as e:
            log.error(f"Error deleting file: {e}")
            raise HTTPException(status_code=500, detail="Error deleting file")


r2_conn = R2Connection()
