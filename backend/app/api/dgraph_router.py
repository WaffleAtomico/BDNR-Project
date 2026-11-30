from fastapi import APIRouter, HTTPException, Query
from app.lib.con_dgh import dgh_conn
from app.models.dgraph_models import Edges, Nodes
from app.utils.dgraph_loader import apply_schema, clear_data, create_edges, create_nodes, run_query
from typing import Any
from app.utils.dgraph_utils import DgraphUtils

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
    query = """
    {
        users(func: type(User)) { total: count(uid) }
        tags(func: type(Tag)) { total: count(uid) }
        pins(func: type(Pin)) { total: count(uid) }
        boards(func: type(Board)) { total: count(uid) }
    }
    """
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
    query = """
    query recommended($user_id: string) {
        var(func: eq(user_id, $user_id)) {
            liked as LIKES
        }
        tags(func: uid(liked)) {
            name
            ~BELONGS (orderdesc: rating, first: %(limit)d) {
                pin_id
                image_url
                rating
            }
        }
    }
    """ % {"limit": limit}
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
    query = """
    query related($tag_id: string) {
        var(func: eq(tag_id, $tag_id)) {
            users as ~LIKES
        }
        var(func: uid(users)) {
            others as LIKES @filter(NOT eq(tag_id, $tag_id))
        }
        var(func: uid(others)) {
            shared as count(~LIKES @filter(uid(users)))
        }
        related(func: uid(others), orderdesc: val(shared), first: %(limit)d) {
            tag_id
            name
            occurrence_count: val(shared)
        }
    }
    """ % {"limit": limit}
    return run_query(query, {"$tag_id": tag_id})["related"]


@router.get("/users/{user_id}/recommended-boards",
            summary="RF-19: boards que siguen los amigos del usuario y él todavía no")
async def get_recommended_boards(user_id: str, limit: int = Query(10, ge=1, le=100)):
    # amigos = usuarios a los que sigue (FOLLOWS). Se excluyen sus boards suscritos y los propios.
    query = """
    query boards($user_id: string) {
        var(func: eq(user_id, $user_id)) {
            friends as FOLLOWS
            mine as SUBSCRIBED
            owned as OWNS
        }
        var(func: uid(friends)) {
            candidates as SUBSCRIBED @filter(NOT uid(mine) AND NOT uid(owned))
        }
        var(func: uid(candidates)) {
            by_friends as count(~SUBSCRIBED @filter(uid(friends)))
        }
        recommended(func: uid(candidates), orderdesc: val(by_friends), first: %(limit)d) {
            board_id
            board_name
            creator_id
            followed_by_friends_count: val(by_friends)
        }
    }
    """ % {"limit": limit}
    return run_query(query, {"$user_id": user_id})["recommended"]


@router.get("/users/{user_id}/network",
            summary="RF-20: a quién sigue el usuario y quiénes de ellos lo siguen de vuelta")
async def get_network(user_id: str):
    query = """
    query network($user_id: string) {
        var(func: eq(user_id, $user_id)) {
            following as FOLLOWS
            followers as ~FOLLOWS
        }
        me(func: eq(user_id, $user_id)) {
            user_id
            username
        }
        follows(func: uid(following), orderasc: username) {
            user_id
            username
        }
        mutuals(func: uid(following)) @filter(uid(followers)) {
            user_id
        }
    }
    """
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


@router.get("/users/{user_id}/suggested-users",
            summary="RF-21: usuarios sin relación directa con el usuario que comparten al menos 3 tags")
async def get_suggested_users(user_id: str,
                              min_shared_tags: int = Query(3, ge=1),
                              limit: int = Query(10, ge=1, le=100)):
    # candidatos = usuarios a los que les gustan tags que a él le gustan, menos él y los que
    # ya sigue o lo siguen. shared = cuántos de sus tags comparten.
    query = """
    query suggestions($user_id: string) {
        var(func: eq(user_id, $user_id)) {
            liked as LIKES
            following as FOLLOWS
            followers as ~FOLLOWS
        }
        var(func: uid(liked)) {
            candidates as ~LIKES @filter(NOT eq(user_id, $user_id) AND NOT uid(following) AND NOT uid(followers))
        }
        var(func: uid(candidates)) {
            shared as count(LIKES @filter(uid(liked)))
        }
        suggested(func: uid(candidates), orderdesc: val(shared), first: %(limit)d) @filter(ge(val(shared), %(min_shared)d)) {
            user_id
            username
            shared_tags_count: val(shared)
        }
    }
    """ % {"limit": limit, "min_shared": min_shared_tags}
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
    query = """
    query hierarchy($pin_id: string) {
        pin(func: eq(pin_id, $pin_id)) @recurse(depth: 10, loop: false) {
            pin_id
            title
            BELONGS
            tag_id
            name
            RELATED
        }
    }
    """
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
    query = """
    query discover($user_id: string) {
        var(func: eq(user_id, $user_id)) {
            interests as LIKES
        }
        var(func: uid(interests)) {
            users_2 as ~LIKES @filter(NOT eq(user_id, $user_id))
            known_pins as ~BELONGS
        }
        var(func: uid(users_2)) {
            tags_3 as LIKES @filter(NOT uid(interests))
        }
        var(func: uid(tags_3)) {
            users_4 as ~LIKES @filter(NOT eq(user_id, $user_id) AND NOT uid(users_2))
        }
        var(func: uid(users_4)) {
            tags_5 as LIKES @filter(NOT uid(interests) AND NOT uid(tags_3))
        }
        hops_3(func: uid(tags_3)) {
            ~BELONGS @filter(NOT uid(known_pins)) {
                pin_id
                title
            }
        }
        hops_5(func: uid(tags_5)) {
            ~BELONGS @filter(NOT uid(known_pins)) {
                pin_id
                title
            }
        }
    }
    """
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
    query = """
    query collaborators($user_id: string, $board_id: string) {
        var(func: eq(board_id, $board_id)) {
            board_tags as THEMED_ON
        }
        var(func: eq(user_id, $user_id)) {
            friends as FOLLOWS
        }
        board(func: eq(board_id, $board_id)) {
            board_id
        }
        contacts(func: uid(friends)) {
            user_id
            username
            LIKES @filter(uid(board_tags)) {
                name
            }
            USES @filter(uid(board_tags)) {
                name
            }
        }
    }
    """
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