"""
Populate de Dgraph: arma el grafo (usuarios, tags, pins, boards y sus relaciones) y lo envía a los
endpoints /dgraph del backend.

Lo llama populate.py (populate_dgraph).
"""
import csv
import json
import math
import os
import random
import re
import unicodedata
import uuid
from collections import Counter
from pathlib import Path

import requests

from app.logger.logger import Logger
from app.models.dgraph_models import EDGE_TYPES

logger = Logger()

# El csv se descarga de https://github.com/luminati-io/Pinterest-dataset-samples
# y debe guardarse en backend/app/populate/data/.
POSTS_CSV_PATH = Path(__file__).resolve().parent / "data" / "Pinterest-posts.csv"

DGRAPH_BASE_URL = f"{os.getenv('BACKEND_URL', 'http://localhost:8001')}/dgraph"

SEED = 42
NODE_CHUNK_SIZE = 1000
EDGE_CHUNK_SIZE = 2000
POPULAR_TAGS_POOL = 200        # los tags más usados en pins, de donde salen los gustos de prueba
BOARD_TAGS = 5                 # tags (THEMED_ON) de cada board
FOLLOWS_RANGE = (5, 15)        # a cuántos usuarios sigue cada usuario
FOLLOW_BACK_PROBABILITY = 0.4  # probabilidad de que el seguido también lo siga
LIKED_OWN_TAGS = 2             # gustos tomados de los tags de sus propios pins
LIKED_POPULAR_TAGS = (4, 8)    # gustos tomados al azar entre los tags populares
SUBSCRIBED_RANGE = (2, 6)      # a cuántos boards ajenos se suscribe cada usuario


def read_posts():
    csv.field_size_limit(10**9)
    with open(POSTS_CSV_PATH, encoding="utf-8-sig", newline="") as fd:
        return list(csv.DictReader(fd))


def json_list(value):
    return json.loads(value or "null") or []


def slugify(name):
    text = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "-", text).strip("-") or "tag"


def build_graph(posts):
    """
    Devuelve {"nodes": {grupo: [nodo, ...]}, "edges": [(relación, id origen, id destino), ...]}.

    Del csv salen: usuarios (autores), pins, tags (hashtags + categories), BELONGS, PUBLISHES, USES y
    RELATED (cada categoría hija apunta a la anterior de la lista categories, que es su padre).
    Datos de prueba (el csv no los trae): rating, boards (1 por usuario), FOLLOWS, LIKES, SUBSCRIBED.
    """
    rng = random.Random(SEED)
    max_likes = max(int(post["likes"] or 0) for post in posts)

    users = {}        # user_id -> username
    pins = []
    tag_ids = {}      # nombre del tag -> tag_id
    used_slugs = set()
    user_tags = {}    # user_id -> tags (nombres, sin repetir) de los pins que publicó
    tag_pin_count = Counter()
    edges = {}        # (relación, origen, destino) -> None; dict para quitar repetidos y conservar orden

    def add_edge(edge_type, source, target):
        edges[(edge_type, source, target)] = None

    def tag_id_of(name):
        if name not in tag_ids:
            slug, n = slugify(name), 2
            while slug in used_slugs:
                slug = f"{slugify(name)}-{n}"
                n += 1
            used_slugs.add(slug)
            tag_ids[name] = slug
        return tag_ids[name]

    for post in posts:
        user_id, pin_id = post["user_id"], post["post_id"]
        categories = json_list(post["categories"])
        tags = list(dict.fromkeys(json_list(post["hashtags"]) + categories))
        likes = int(post["likes"] or 0)

        users.setdefault(user_id, post["user_name"])
        pins.append({
            "pin_id": pin_id,
            "title": post["title"] or "Sin título",
            "image_url": post["image_video_url"],
            "rating": round(1 + 4 * math.log1p(likes) / math.log1p(max_likes), 1),
        })

        add_edge("PUBLISHES", user_id, pin_id)
        own_tags = user_tags.setdefault(user_id, [])
        for tag in tags:
            add_edge("BELONGS", pin_id, tag_id_of(tag))
            add_edge("USES", user_id, tag_id_of(tag))
            tag_pin_count[tag] += 1
            if tag not in own_tags:
                own_tags.append(tag)
        for parent, child in zip(categories, categories[1:]):
            add_edge("RELATED", tag_id_of(child), tag_id_of(parent))

    # boards: 1 por usuario, con los tags más usados entre los de sus pins como temática
    boards, board_of_user = [], {}
    for user_id, username in users.items():
        board_id = str(uuid.uuid5(uuid.NAMESPACE_URL, f"dgraph-board:{user_id}"))
        board_of_user[user_id] = board_id
        boards.append({"board_id": board_id, "board_name": f"Tablero de {username}", "creator_id": user_id})
        add_edge("OWNS", user_id, board_id)
        most_used = sorted(user_tags[user_id], key=lambda t: (-tag_pin_count[t], t))
        for tag in most_used[:BOARD_TAGS]:
            add_edge("THEMED_ON", board_id, tag_id_of(tag))

    user_ids = list(users)

    # FOLLOWS: cada usuario sigue a varios; parte de ellos lo sigue de vuelta
    for user_id in user_ids:
        others = [u for u in rng.sample(user_ids, rng.randint(*FOLLOWS_RANGE) + 1) if u != user_id]
        for other in others:
            add_edge("FOLLOWS", user_id, other)
            if rng.random() < FOLLOW_BACK_PROBABILITY:
                add_edge("FOLLOWS", other, user_id)

    # LIKES: algunos tags de sus propios pins + tags populares (más probables los más usados)
    popular = sorted(tag_pin_count, key=lambda t: (-tag_pin_count[t], t))[:POPULAR_TAGS_POOL]
    weights = [tag_pin_count[t] for t in popular]
    for user_id in user_ids:
        own = user_tags[user_id]
        liked = rng.sample(own, min(LIKED_OWN_TAGS, len(own)))
        liked += rng.choices(popular, weights, k=rng.randint(*LIKED_POPULAR_TAGS))
        for tag in dict.fromkeys(liked):
            add_edge("LIKES", user_id, tag_id_of(tag))

    # SUBSCRIBED: boards de otros usuarios
    for user_id in user_ids:
        others = [u for u in user_ids if u != user_id]
        for other in rng.sample(others, rng.randint(*SUBSCRIBED_RANGE)):
            add_edge("SUBSCRIBED", user_id, board_of_user[other])

    return {
        "nodes": {
            "users": [{"user_id": uid, "username": name} for uid, name in users.items()],
            "tags": [{"tag_id": tid, "name": name} for name, tid in tag_ids.items()],
            "pins": pins,
            "boards": boards,
        },
        "edges": list(edges),
    }


def post_to_dgraph(endpoint, body=None):
    """Hace un POST al backend. Devuelve el JSON de la respuesta, o None si falló."""
    response = requests.post(DGRAPH_BASE_URL + endpoint, json=body, timeout=300)

    if not response.ok:
        logger.error(f"Error en {endpoint}: {response.status_code} - {response.text}")
        return None
    return response.json()


def chunks(items, size):
    for start in range(0, len(items), size):
        yield items[start:start + size]


def populate_dgraph():
    graph = build_graph(read_posts())

    response = requests.get(DGRAPH_BASE_URL + "/stats", timeout=60)
    if not response.ok:
        logger.error(f"No se pudo consultar Dgraph: {response.status_code} - {response.text}")
        return

    stats = response.json()
    if any(stats.values()):
        logger.warning(
            f"Dgraph ya tiene datos {stats}. No se carga nada para no duplicar; "
            "para empezar de cero usa DELETE /dgraph/data."
        )
        return

    if post_to_dgraph("/schema") is None:
        return

    # 1) nodos: Dgraph responde con el uid de cada uno
    uids = {group: {} for group in graph["nodes"]}
    for group, nodes in graph["nodes"].items():
        for chunk in chunks(nodes, NODE_CHUNK_SIZE):
            result = post_to_dgraph("/nodes", {group: chunk})
            if result is None:
                return
            uids[group].update(result["uids"][group])
        logger.info(f"Dgraph: {len(nodes)} {group} creados")

    # 2) relaciones: se pasan de ids a uid
    edges = []
    for edge_type, source, target in graph["edges"]:
        source_group, target_group = EDGE_TYPES[edge_type]
        edges.append({
            "type": edge_type,
            "from_uid": uids[source_group][source],
            "to_uid": uids[target_group][target],
        })
    for chunk in chunks(edges, EDGE_CHUNK_SIZE):
        if post_to_dgraph("/edges", {"edges": chunk}) is None:
            return

    counts = Counter(edge["type"] for edge in edges)
    logger.info(f"Dgraph: {len(edges)} relaciones creadas {dict(counts)}")