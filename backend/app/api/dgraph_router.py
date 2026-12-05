import json

import pydgraph
from fastapi import APIRouter, HTTPException, Query
from app.lib.con_dgh import dgh_conn
from app.models.dgraph_models import Edges, Nodes
from app.utils.dgraph_loader import apply_schema, clear_data, create_edges, create_nodes, run_query
from app.utils.dgraph_utils import (
    DgraphBlock,
    DgraphRelationFormat,
    DgraphUtils,
    DgraphValueVar,
)

router = APIRouter(prefix="/dgraph", tags=["Dgraph"])
dgh_u = DgraphUtils()

@router.get("/data")
async def get_dgraph_data():
    query = dgh_u.create_dgraph_query(
        query_name="q",
        queryfunc='eq(name, "test")',
        attributes=["uid", "name"]
    )
    try:
        result = dgh_conn.execute_query(query)
        return {"data": result}
    except Exception as e:
        return {"error": str(e)}


# ---------------------------------------------------------------------------
# Carga de datos (los usa el populate)
# ---------------------------------------------------------------------------

@router.post("/schema", summary="Crea o actualiza el schema (nodos, índices y relaciones)")
async def create_schema():
    apply_schema()
    return {"message": "Schema aplicado"}


@router.post("/nodes", summary="Crea nodos; responde con el uid de Dgraph de cada uno")
async def post_nodes(nodes: Nodes):
    return {"uids": create_nodes(nodes)}


@router.post("/edges", summary="Crea relaciones entre nodos usando sus uid")
async def post_edges(edges: Edges):
    return {"created": create_edges(edges)}


@router.get("/stats", summary="Cuántos nodos de cada tipo hay en Dgraph")
async def get_stats():
    query = dgh_u.create_query([
        DgraphBlock("users", "type(User)", attributes=[DgraphRelationFormat("count(uid)", alias="total")]),
        DgraphBlock("tags", "type(Tag)", attributes=[DgraphRelationFormat("count(uid)", alias="total")]),
        DgraphBlock("pins", "type(Pin)", attributes=[DgraphRelationFormat("count(uid)", alias="total")]),
        DgraphBlock("boards", "type(Board)", attributes=[DgraphRelationFormat("count(uid)", alias="total")]),
    ])
    result = run_query(query)
    return {name: (rows[0]["total"] if rows else 0) for name, rows in result.items()}


@router.delete("/data", summary="Borra todos los nodos y relaciones (conserva el schema)")
async def delete_data():
    clear_data()
    return {"message": "Datos eliminados"}


# ---------------------------------------------------------------------------
# Consultas
# ---------------------------------------------------------------------------

@router.get("/users/{user_id}/recommended-pins",
            summary="RF-17: pins mejor evaluados de los temas (tags) que le gustan al usuario")
async def get_recommended_pins(user_id: str, limit: int = Query(20, ge=1, le=100)):
    # usuario -> LIKES -> tags -> (BELONGS al revés) -> pins, del mejor al peor evaluado
    query = dgh_u.create_query(
        name="recommended",
        variables=["$user_id: string"],
        blocks=[
            DgraphBlock("var", "eq(user_id, $user_id)", attributes=[
                DgraphValueVar("liked", "LIKES"),
            ]),
            DgraphBlock("tags", "uid(liked)", attributes=["name"], relations=[
                DgraphRelationFormat(
                    "~BELONGS",
                    values=["pin_id", "image_url", "rating"],
                    directive=f"(orderdesc: rating, first: {limit})",
                ),
            ]),
        ],
    )
    result = run_query(query, {"$user_id": user_id})

    best = {}  # un pin puede venir por varios tags: se queda con el de mejor rating
    for tag in result["tags"]:
        for pin in tag.get("~BELONGS", []):
            if pin["pin_id"] not in best:
                best[pin["pin_id"]] = {**pin, "tag_name": tag["name"]}

    pins = sorted(best.values(), key=lambda p: (-p["rating"], p["pin_id"]))[:limit]
    return [{"pin_id": p["pin_id"], "image_url": p["image_url"], "tag_name": p["tag_name"]} for p in pins]


@router.get("/tags/{tag_id}/related-tags",
            summary="RF-18: tags relacionados indirectamente (los que siguen los usuarios que también siguen este tag)")
async def get_related_tags(tag_id: str, limit: int = Query(10, ge=1, le=100)):
    # tag <- LIKES <- usuarios -> LIKES -> otros tags; occurrence_count = usuarios que comparten ambos
    query = dgh_u.create_query(
        name="related",
        variables=["$tag_id: string"],
        blocks=[
            DgraphBlock("var", "eq(tag_id, $tag_id)", attributes=[
                DgraphValueVar("users", "~LIKES"),
            ]),
            DgraphBlock("var", "uid(users)", attributes=[
                DgraphValueVar("others", "LIKES", filter="NOT eq(tag_id, $tag_id)"),
            ]),
            DgraphBlock("var", "uid(others)", attributes=[
                DgraphValueVar("shared", "count(~LIKES @filter(uid(users)))"),
            ]),
            DgraphBlock("related", "uid(others)",
                        pagination=f"orderdesc: val(shared), first: {limit}",
                        attributes=[
                            "tag_id",
                            "name",
                            DgraphRelationFormat("val(shared)", alias="occurrence_count"),
                        ]),
        ],
    )
    return run_query(query, {"$tag_id": tag_id})["related"]


@router.get("/users/{user_id}/recommended-boards",
            summary="RF-19: boards que siguen los amigos del usuario y él todavía no")
async def get_recommended_boards(user_id: str, limit: int = Query(10, ge=1, le=100)):
    # amigos = usuarios a los que sigue (FOLLOWS). Se excluyen sus boards suscritos y los propios.
    query = dgh_u.create_query(
        name="boards",
        variables=["$user_id: string"],
        blocks=[
            DgraphBlock("var", "eq(user_id, $user_id)", attributes=[
                DgraphValueVar("friends", "FOLLOWS"),
                DgraphValueVar("mine", "SUBSCRIBED"),
                DgraphValueVar("owned", "OWNS"),
            ]),
            DgraphBlock("var", "uid(friends)", attributes=[
                DgraphValueVar("candidates", "SUBSCRIBED",
                               filter="NOT uid(mine) AND NOT uid(owned)"),
            ]),
            DgraphBlock("var", "uid(candidates)", attributes=[
                DgraphValueVar("by_friends", "count(~SUBSCRIBED @filter(uid(friends)))"),
            ]),
            DgraphBlock("recommended", "uid(candidates)",
                        pagination=f"orderdesc: val(by_friends), first: {limit}",
                        attributes=[
                            "board_id",
                            "board_name",
                            "creator_id",
                            DgraphRelationFormat("val(by_friends)", alias="followed_by_friends_count"),
                        ]),
        ],
    )
    return run_query(query, {"$user_id": user_id})["recommended"]


@router.get("/users/{user_id}/network",
            summary="RF-20: a quién sigue el usuario y quiénes de ellos lo siguen de vuelta")
async def get_network(user_id: str):
    query = dgh_u.create_query(
        name="network",
        variables=["$user_id: string"],
        blocks=[
            DgraphBlock("var", "eq(user_id, $user_id)", attributes=[
                DgraphValueVar("following", "FOLLOWS"),
                DgraphValueVar("followers", "~FOLLOWS"),
            ]),
            DgraphBlock("me", "eq(user_id, $user_id)", attributes=[
                "user_id",
                "username",
                DgraphRelationFormat("count(~FOLLOWS)", alias="followers_count"),
            ]),
            DgraphBlock("follows", "uid(following)", pagination="orderasc: username",
                        attributes=["user_id", "username"]),
            DgraphBlock("mutuals", "uid(following)",
                        directives=["@filter(uid(followers))"],
                        attributes=["user_id"]),
        ],
    )
    result = run_query(query, {"$user_id": user_id})
    if not result["me"]:
        raise HTTPException(status_code=404, detail=f"El usuario {user_id} no existe")

    mutual_ids = {u["user_id"] for u in result["mutuals"]}
    following = [
        {
            "user_id": u["user_id"],
            "username": u["username"],
            "follows_back": u["user_id"] in mutual_ids,
            "relation_back": "FOLLOWS" if u["user_id"] in mutual_ids else None,
        }
        for u in result["follows"]
    ]
    return {**result["me"][0], "following": following, "mutual_count": len(mutual_ids)}


def _user_uids(user_id: str, target_id: str) -> tuple[str, str]:
    query = dgh_u.create_query(
        name="follow",
        variables=["$user_id: string", "$target_id: string"],
        blocks=[
            DgraphBlock("me", "eq(user_id, $user_id)", attributes=["uid"]),
            DgraphBlock("target", "eq(user_id, $target_id)", attributes=["uid"]),
        ],
    )
    result = run_query(query, {"$user_id": user_id, "$target_id": target_id})
    if not result["me"]:
        raise HTTPException(status_code=404, detail=f"El usuario {user_id} no existe")
    if not result["target"]:
        raise HTTPException(status_code=404, detail=f"El usuario {target_id} no existe")
    return result["me"][0]["uid"], result["target"][0]["uid"]


def _set_follow(user_id: str, target_id: str, follow: bool) -> None:
    if user_id == target_id:
        raise HTTPException(status_code=400, detail="Un usuario no puede seguirse a sí mismo")
    source_uid, target_uid = _user_uids(user_id, target_id)
    edge = {"uid": source_uid, "FOLLOWS": [{"uid": target_uid}]}
    if follow:
        mutation = pydgraph.Mutation(set_json=json.dumps(edge).encode("utf-8"))
    else:
        mutation = pydgraph.Mutation(delete_json=json.dumps(edge).encode("utf-8"))
    dgh_conn.execute_mutation(mutation)


@router.post("/users/{user_id}/follows/{target_id}",
             summary="Sigue a otro usuario (relación FOLLOWS)")
async def follow_user(user_id: str, target_id: str):
    _set_follow(user_id, target_id, True)
    return {"user_id": user_id, "target_id": target_id, "following": True}


@router.delete("/users/{user_id}/follows/{target_id}",
               summary="Deja de seguir a otro usuario")
async def unfollow_user(user_id: str, target_id: str):
    _set_follow(user_id, target_id, False)
    return {"user_id": user_id, "target_id": target_id, "following": False}


@router.get("/users/{user_id}/suggested-users",
            summary="RF-21: usuarios sin relación directa con el usuario que comparten al menos 3 tags")
async def get_suggested_users(user_id: str,
                              min_shared_tags: int = Query(3, ge=1),
                              limit: int = Query(10, ge=1, le=100)):
    # candidatos = usuarios a los que les gustan tags que a él le gustan, menos él y los que
    # ya sigue o lo siguen. shared = cuántos de sus tags comparten.
    query = dgh_u.create_query(
        name="suggestions",
        variables=["$user_id: string"],
        blocks=[
            DgraphBlock("var", "eq(user_id, $user_id)", attributes=[
                DgraphValueVar("liked", "LIKES"),
                DgraphValueVar("following", "FOLLOWS"),
                DgraphValueVar("followers", "~FOLLOWS"),
            ]),
            DgraphBlock("var", "uid(liked)", attributes=[
                DgraphValueVar("candidates", "~LIKES",
                               filter="NOT eq(user_id, $user_id) AND NOT uid(following) AND NOT uid(followers)"),
            ]),
            DgraphBlock("var", "uid(candidates)", attributes=[
                DgraphValueVar("shared", "count(LIKES @filter(uid(liked)))"),
            ]),
            DgraphBlock("suggested", "uid(candidates)",
                        pagination=f"orderdesc: val(shared), first: {limit}",
                        directives=[f"@filter(ge(val(shared), {min_shared_tags}))"],
                        attributes=[
                            "user_id",
                            "username",
                            DgraphRelationFormat("val(shared)", alias="shared_tags_count"),
                        ]),
        ],
    )
    return run_query(query, {"$user_id": user_id})["suggested"]


def _hierarchy_paths(tag, path):
    """Recorre RELATED hacia arriba (subcategoría -> categoría padre) y devuelve cada camino hoja -> raíz."""
    path = path + [{"tag_id": tag["tag_id"], "name": tag["name"]}]
    parents = tag.get("RELATED", [])
    if not parents:
        return [path]
    paths = []
    for parent in parents:
        paths.extend(_hierarchy_paths(parent, path))
    return paths


@router.get("/pins/{pin_id}/hierarchy",
            summary="RF-22: jerarquía de categorías de un pin (de la raíz al tag específico)")
async def get_pin_hierarchy(pin_id: str):
    query = dgh_u.create_query(
        name="hierarchy",
        variables=["$pin_id: string"],
        blocks=[
            DgraphBlock("pin", "eq(pin_id, $pin_id)",
                        directives=["@recurse(depth: 10, loop: false)"],
                        attributes=["pin_id", "title", "BELONGS", "tag_id", "name", "RELATED"]),
        ],
    )
    result = run_query(query, {"$pin_id": pin_id})
    if not result["pin"]:
        raise HTTPException(status_code=404, detail=f"El pin {pin_id} no existe")

    pin = result["pin"][0]
    paths = []
    for tag in pin.get("BELONGS", []):
        for leaf_to_root in _hierarchy_paths(tag, []):
            if len(leaf_to_root) >= 2:  # tags sueltos (sin categoría padre) no forman jerarquía
                paths.append(list(reversed(leaf_to_root)))

    # si el pin pertenece a "Animals > Pet Supplies" y a "Animals > Pet Supplies > Dog Supplies",
    # solo se muestra la completa
    def is_start_of_another(path):
        ids = [t["tag_id"] for t in path]
        return any(other is not path and [t["tag_id"] for t in other][:len(ids)] == ids for other in paths)

    hierarchies = []
    for root_to_leaf in paths:
        if is_start_of_another(root_to_leaf):
            continue
        tags = [{**t, "level": level} for level, t in enumerate(root_to_leaf, start=1)]
        hierarchies.append({"path": " > ".join(t["name"] for t in tags), "tags": tags})

    hierarchies.sort(key=lambda h: (-len(h["tags"]), h["path"]))
    return {"pin_id": pin["pin_id"], "title": pin.get("title", ""), "hierarchies": hierarchies}


@router.get("/users/{user_id}/discover-pins",
            summary="RF-23: pins conectados a tags a 3 o más saltos de la red de intereses del usuario")
async def get_discover_pins(user_id: str,
                            min_hops: int = Query(3, ge=3),
                            limit: int = Query(20, ge=1, le=100)):
    # Saltos desde el usuario: sus tags (LIKES) están a 1; los tags que les gustan a usuarios que
    # comparten alguno de sus tags están a 3; los del siguiente círculo, a 5.
    # distance_hops es la distancia al tag por el que llega el pin.
    query = dgh_u.create_query(
        name="discover",
        variables=["$user_id: string"],
        blocks=[
            DgraphBlock("var", "eq(user_id, $user_id)", attributes=[
                DgraphValueVar("interests", "LIKES"),
            ]),
            DgraphBlock("var", "uid(interests)", attributes=[
                DgraphValueVar("users_2", "~LIKES", filter="NOT eq(user_id, $user_id)"),
                DgraphValueVar("known_pins", "~BELONGS"),
            ]),
            DgraphBlock("var", "uid(users_2)", attributes=[
                DgraphValueVar("tags_3", "LIKES", filter="NOT uid(interests)"),
            ]),
            DgraphBlock("var", "uid(tags_3)", attributes=[
                DgraphValueVar("users_4", "~LIKES",
                               filter="NOT eq(user_id, $user_id) AND NOT uid(users_2)"),
            ]),
            DgraphBlock("var", "uid(users_4)", attributes=[
                DgraphValueVar("tags_5", "LIKES", filter="NOT uid(interests) AND NOT uid(tags_3)"),
            ]),
            DgraphBlock("hops_3", "uid(tags_3)", relations=[
                DgraphRelationFormat("~BELONGS", values=["pin_id", "title"],
                                     filter="NOT uid(known_pins)"),
            ]),
            DgraphBlock("hops_5", "uid(tags_5)", relations=[
                DgraphRelationFormat("~BELONGS", values=["pin_id", "title"],
                                     filter="NOT uid(known_pins)"),
            ]),
        ],
    )
    result = run_query(query, {"$user_id": user_id})

    pins = {}
    for hops, block in ((3, "hops_3"), (5, "hops_5")):
        if hops < min_hops:
            continue
        for tag in result[block]:
            for pin in tag.get("~BELONGS", []):
                pins.setdefault(pin["pin_id"], {"pin_id": pin["pin_id"], "title": pin["title"], "distance_hops": hops})

    return sorted(pins.values(), key=lambda p: (p["distance_hops"], p["pin_id"]))[:limit]


@router.get("/users/{user_id}/boards/{board_id}/collaborator-suggestions",
            summary="RF-24: contactos del usuario que interactúan con los mismos tags del board")
async def get_collaborator_suggestions(user_id: str,
                                       board_id: str,
                                       min_matches: int = Query(1, ge=1),
                                       limit: int = Query(10, ge=1, le=100)):
    # contactos = usuarios a los que sigue. Interactuar con un tag = que le guste (LIKES) o lo use (USES).
    query = dgh_u.create_query(
        name="collaborators",
        variables=["$user_id: string", "$board_id: string"],
        blocks=[
            DgraphBlock("var", "eq(board_id, $board_id)", attributes=[
                DgraphValueVar("board_tags", "THEMED_ON"),
            ]),
            DgraphBlock("var", "eq(user_id, $user_id)", attributes=[
                DgraphValueVar("friends", "FOLLOWS"),
            ]),
            DgraphBlock("board", "eq(board_id, $board_id)", attributes=["board_id"]),
            DgraphBlock("contacts", "uid(friends)", attributes=["user_id", "username"], relations=[
                DgraphRelationFormat("LIKES", values=["name"], filter="uid(board_tags)"),
                DgraphRelationFormat("USES", values=["name"], filter="uid(board_tags)"),
            ]),
        ],
    )
    result = run_query(query, {"$user_id": user_id, "$board_id": board_id})
    if not result["board"]:
        raise HTTPException(status_code=404, detail=f"El board {board_id} no existe")

    suggestions = []
    for contact in result["contacts"]:
        matching = sorted({t["name"] for t in contact.get("LIKES", []) + contact.get("USES", [])})
        if len(matching) >= min_matches:
            suggestions.append({"user_id": contact["user_id"], "username": contact["username"], "matching_tags": matching})

    suggestions.sort(key=lambda s: (-len(s["matching_tags"]), s["user_id"]))
    return suggestions[:limit]