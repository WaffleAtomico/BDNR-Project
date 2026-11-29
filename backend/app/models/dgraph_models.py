from typing import List, Literal

from pydantic import BaseModel, Field

# Schema de Dgraph (nodos, índices y relaciones del documento, sección Dgraph > Modelado).
# Además de los índices fulltext del documento:
#   - los ids llevan índice exact: sin él no se puede usar eq(user_id, ...) para localizar un nodo;
#   - username lleva también exact y rating lleva índice float: Dgraph solo permite ordenar
#     (orderasc / orderdesc) por predicados con un índice que ordene;
#   - las relaciones llevan @reverse para recorrerlas al revés (~LIKES = usuarios a los que les
#     gusta un tag).
DGRAPH_SCHEMA = """
user_id: string @index(exact) .
username: string @index(exact, fulltext) .

tag_id: string @index(exact) .
name: string @index(fulltext) .

pin_id: string @index(exact) .
title: string @index(fulltext) .
image_url: string .
rating: float @index(float) .

board_id: string @index(exact) .
board_name: string @index(fulltext) .
creator_id: string @index(exact) .

FOLLOWS: [uid] @reverse .
LIKES: [uid] @reverse .
USES: [uid] @reverse .
SUBSCRIBED: [uid] @reverse .
OWNS: [uid] @reverse .
PUBLISHES: [uid] @reverse .
BELONGS: [uid] @reverse .
THEMED_ON: [uid] @reverse .
RELATED: [uid] @reverse .

type User {
    user_id
    username
    FOLLOWS
    LIKES
    USES
    SUBSCRIBED
    OWNS
    PUBLISHES
}

type Tag {
    tag_id
    name
    RELATED
}

type Pin {
    pin_id
    title
    image_url
    rating
    BELONGS
}

type Board {
    board_id
    board_name
    creator_id
    THEMED_ON
}
"""

# Relaciones permitidas (nombre -> (tipo de origen, tipo de destino)).
EDGE_TYPES = {
    "FOLLOWS": ("users", "users"),
    "LIKES": ("users", "tags"),
    "USES": ("users", "tags"),
    "SUBSCRIBED": ("users", "boards"),
    "OWNS": ("users", "boards"),
    "PUBLISHES": ("users", "pins"),
    "BELONGS": ("pins", "tags"),
    "THEMED_ON": ("boards", "tags"),
    "RELATED": ("tags", "tags"),
}


class User(BaseModel):
    user_id: str
    username: str


class Tag(BaseModel):
    tag_id: str
    name: str


class Pin(BaseModel):
    pin_id: str
    title: str
    image_url: str
    rating: float


class Board(BaseModel):
    board_id: str
    board_name: str
    creator_id: str


class Nodes(BaseModel):
    """Nodos a crear. Se puede mandar solo algunos de los grupos."""
    users: List[User] = []
    tags: List[Tag] = []
    pins: List[Pin] = []
    boards: List[Board] = []


class Edge(BaseModel):
    type: Literal[
        "FOLLOWS", "LIKES", "USES", "SUBSCRIBED", "OWNS",
        "PUBLISHES", "BELONGS", "THEMED_ON", "RELATED",
    ]
    from_uid: str = Field(pattern=r"^0x[0-9a-f]+$")
    to_uid: str = Field(pattern=r"^0x[0-9a-f]+$")


class Edges(BaseModel):
    edges: List[Edge]