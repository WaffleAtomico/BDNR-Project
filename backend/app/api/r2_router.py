from app.lib.con_r2 import r2_conn
from fastapi import APIRouter, File, Query, UploadFile

router = APIRouter(prefix="/r2", tags=["R2"])


@router.post("/upload")
async def upload_image_endpoint(file: UploadFile = File(...), folder: str = "images"):
    result = await r2_conn.upload_image(file, folder)
    return {
        "success": True,
        "message": "Image uploaded successfully",
        "data": result,
    }


@router.get("/images")
def list_images_endpoint(prefix: str = "images", limit: int = Query(20, ge=1, le=100)):
    return {
        "success": True,
        "data": r2_conn.list_images(prefix, limit),
    }


@router.delete("/images/{key:path}")
def delete_image_endpoint(key: str):
    r2_conn.delete_file(key)
    return {
        "success": True,
        "message": "Image deleted",
    }
