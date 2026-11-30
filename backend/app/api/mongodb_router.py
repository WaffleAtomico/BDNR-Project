from typing import List

from app.lib.config import settings
from app.lib.con_mdb import mdb_conn
from app.models.mongodb_models import Board, Comment, Pin
from fastapi import APIRouter, Query

router = APIRouter(prefix="/mongodb", tags=["MongoDB"])

# Nombre de la base de datos (variable MONGO_DB del .env).
db = mdb_conn.execute_query(settings.MONGO_DB)


def project(*fields):
    """Etapa $project que oculta _id y deja solo los campos indicados."""
    return {"$project": {"_id": 0, **{field: 1 for field in fields}}}


# Crear 

@router.post("/pins")
async def create_pin(pin: Pin):
    db["pins"].insert_one(pin.model_dump())
    return {"message": "Pin creado"}


@router.post("/boards")
async def create_board(board: Board):
    db["boards"].insert_one(board.model_dump())
    return {"message": "Board creado"}


@router.post("/comments")
async def create_comment(comment: Comment):
    db["comments"].insert_one(comment.model_dump())
    return {"message": "Comentario creado"}


# Consultas (un endpoint por requerimiento RF-09 a RF-16)

@router.get("/pins/by-ids", summary="RF-09: pins a partir de una lista de pin_id (máx. 20)")
async def get_pins_by_ids(pin_ids: List[str] = Query(...)):
    pipeline = [
        {"$match": {"pin_id": {"$in": pin_ids}}},
        {"$limit": 20},
        project("pin_id", "title", "description", "url", "tags", "author_id", "created_at"),
    ]
    return list(db["pins"].aggregate(pipeline))


@router.get("/pins/top-saved", summary="RF-10: los 10 pins con más guardados")
async def get_top_saved_pins():
    pipeline = [
        {"$sort": {"save_count": -1, "created_at": -1}},
        {"$limit": 10},
        project("pin_id", "title", "url", "author_id", "save_count"),
    ]
    return list(db["pins"].aggregate(pipeline))


@router.get("/pins/largest", summary="RF-11: los 10 pins con mayor tamaño de archivo")
async def get_largest_pins():
    pipeline = [
        {"$match": {"size_bytes": {"$gt": 0}}},
        {"$sort": {"size_bytes": -1}},
        {"$limit": 10},
        project("pin_id", "title", "url", "size_bytes"),
    ]
    return list(db["pins"].aggregate(pipeline))


@router.get("/pins/by-tag", summary="RF-12: los 10 pins más recientes con una etiqueta")
async def get_pins_by_tag(tag: str):
    pipeline = [
        {"$match": {"tags": tag}},
        {"$sort": {"created_at": -1}},
        {"$limit": 10},
        project("pin_id", "title", "description", "url", "tags", "author_id", "created_at"),
    ]
    return list(db["pins"].aggregate(pipeline))


@router.get("/pins/recent", summary="RF-15: los 20 pins publicados más recientemente")
async def get_recent_pins():
    pipeline = [
        {"$sort": {"created_at": -1}},
        {"$limit": 20},
        project("pin_id", "title", "description", "url", "author_id", "tags", "created_at"),
    ]
    return list(db["pins"].aggregate(pipeline))


@router.get("/pins/{pin_id}/comments", summary="RF-14: los 20 comentarios más recientes de un pin")
async def get_pin_comments(pin_id: str):
    pipeline = [
        {"$match": {"pin_id": pin_id}},
        {"$sort": {"created_at": -1}},
        {"$limit": 20},
        project("comment_id", "pin_id", "user_id", "text", "created_at"),
    ]
    return list(db["comments"].aggregate(pipeline))


@router.get("/users/{user_id}/top-tags", summary="RF-13: las 5 etiquetas más frecuentes en los boards de un usuario")
async def get_user_top_tags(user_id: str):
    pipeline = [
        {"$match": {"author_id": user_id}},
        # $setUnion quita etiquetas repetidas dentro de un mismo board (cuenta 1 por board)
        {"$project": {"tags": {"$setUnion": ["$tags", []]}}},
        {"$unwind": "$tags"},
        {"$group": {"_id": "$tags", "board_count": {"$sum": 1}}},
        {"$sort": {"board_count": -1, "_id": 1}},
        {"$limit": 5},
        {"$project": {"_id": 0, "tag": "$_id", "board_count": 1}},
    ]
    return list(db["boards"].aggregate(pipeline))


@router.get("/users/{user_id}/boards", summary="RF-16: los 20 boards más recientes de un usuario")
async def get_user_boards(user_id: str):
    pipeline = [
        {"$match": {"author_id": user_id}},
        {"$sort": {"created_at": -1}},
        {"$limit": 20},
        project("board_id", "title", "description", "tags", "author_id", "created_at"),
    ]
    return list(db["boards"].aggregate(pipeline))