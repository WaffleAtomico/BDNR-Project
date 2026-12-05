from typing import Literal

from app.utils.dgraph_utils import (
    DgraphIndexFormat as Predicate,
)
from app.utils.dgraph_utils import (
    DgraphIndexType as IndexType,
)
from app.utils.dgraph_utils import (
    DgraphTypeFormat as DgraphType,
)
from app.utils.dgraph_utils import (
    DgraphUtils,
)
from pydantic import BaseModel, Field

# Schema de Dgraph (nodos, índices y relaciones del documento, sección Dgraph > Modelado).
# Además de los índices fulltext del documento:
#   - los ids llevan índice exact: sin él no se puede usar eq(user_id, ...) para localizar un nodo;
#   - rating lleva índice float: Dgraph solo permite ordenar (orderasc / orderdesc) por
#     predicados con un índice que ordene;
#   - las relaciones llevan @reverse para recorrerlas al revés (~LIKES = usuarios a los que les
#     gusta un tag).
_PREDICATES = [
    Predicate("user_id", "string", IndexType.INDEX_EXACT),
    Predicate("username", "string", IndexType.INDEX_FULLTEXT),
    Predicate("pin_id", "string", IndexType.INDEX_EXACT),
    Predicate("image_url", "string"),
    Predicate("title", "string", IndexType.INDEX_FULLTEXT),
    Predicate("rating", "float", IndexType.INDEX_FLOAT),
    Predicate("tag_id", "string", IndexType.INDEX_EXACT),
    Predicate("name", "string", [IndexType.INDEX_FULLTEXT, IndexType.INDEX_EXACT]),
    Predicate("board_id", "string", IndexType.INDEX_EXACT),
    Predicate("board_name", "string", IndexType.INDEX_FULLTEXT),
    Predicate("creator_id", "string", IndexType.INDEX_EXACT),
    Predicate("FOLLOWS", "[uid]", reverse=True),
    Predicate("LIKES", "[uid]", reverse=True),
    Predicate("USES", "[uid]", reverse=True),
    Predicate("SUBSCRIBED", "[uid]", reverse=True),
    Predicate("OWNS", "[uid]", reverse=True),
    Predicate("PUBLISHES", "[uid]", reverse=True),
    Predicate("BELONGS", "[uid]", reverse=True),
    Predicate("THEMED_ON", "[uid]", reverse=True),
    Predicate("RELATED", "[uid]", reverse=True),
]

_TYPES = [
    DgraphType("User", [
        "user_id", "username", "FOLLOWS", "LIKES", "USES",
        "SUBSCRIBED", "OWNS", "PUBLISHES",
    ]),
    DgraphType("Pin", ["pin_id", "image_url", "title", "rating", "BELONGS"]),
    DgraphType("Tag", ["tag_id", "name", "RELATED"]),
    DgraphType("Board", ["board_id", "board_name", "creator_id", "THEMED_ON"]),
]

DGRAPH_SCHEMA = DgraphUtils().create_full_schema(_TYPES, _PREDICATES)

# Relaciones permitidas (nombre -> (tipo de origen, tipo de destino)). Facets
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
    users: list[User] = []
    tags: list[Tag] = []
    pins: list[Pin] = []
    boards: list[Board] = []


class Edge(BaseModel):
    type: Literal[
        "FOLLOWS", "LIKES", "USES", "SUBSCRIBED", "OWNS",
        "PUBLISHES", "BELONGS", "THEMED_ON", "RELATED",
    ]
    from_uid: str = Field(pattern=r"^0x[0-9a-f]+$")
    to_uid: str = Field(pattern=r"^0x[0-9a-f]+$")


class Edges(BaseModel):
    edges: list[Edge]
