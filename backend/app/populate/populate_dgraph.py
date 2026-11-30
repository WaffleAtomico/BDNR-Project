"""
Populate de Dgraph: extrae nodos (User, Pin, Tag, Board) y construye las
relaciones del grafo a partir de Pinterest-posts.csv hacia los endpoints /dgraph.

Lo llama populate.py (populate_dgraph).
"""
import csv
import json
import random
import uuid
from pathlib import Path

import requests

from app.logger.Logger import Logger

logger = Logger()

POSTS_CSV_PATH = Path(__file__).resolve().parent / "data" / "Pinterest-posts.csv"
DGRAPH_BASE_URL = "http://localhost:8001/dgraph"


def post_to_dgraph(endpoint, payload, label):
    response = requests.post(DGRAPH_BASE_URL + endpoint, json=payload)

    if not response.ok:
        logger.error(
            f"Error al cargar {label} en Dgraph: "
            f"{response.status_code} - {response.text}"
        )


def make_uuid(namespace_key: str) -> str:
    """Genera UUIDs deterministas para mantener consistencia entre ejecuciones."""
    return str(uuid.uuid5(uuid.NAMESPACE_DNS, namespace_key))


def parse_json_list(raw_value: str) -> list[str]:
    items = json.loads(raw_value or "null") or []
    return [item.strip() for item in items if item and item.strip()]


def read_csv_rows():
    with open(POSTS_CSV_PATH, encoding="utf-8-sig", newline="") as fd:
        return list(csv.DictReader(fd))


def build_graph_data(rows):
    rng = random.Random(42)

    users = {}          # user_id -> dict
    tags = {}           # tag_name_lower -> dict
    pins = []           # list[dict]
    boards = []         # list[dict]
    relationships = []  # list[dict] con {from_type, from_id, rel, to_type, to_id}

    pins_by_author = {}
    uses_pairs = set()
    related_pairs = set()

    def get_or_create_tag(raw_name: str) -> str:
        key = raw_name.lower()
        if key not in tags:
            tags[key] = {
                "tag_id": make_uuid(f"tag:{key}"),
                "name": raw_name,
            }
        return tags[key]["tag_id"]

    # 1. Extraer Users, Pins, Tags y relaciones directas (PUBLISHES, BELONGS, USES, RELATED)
    for post in rows:
        user_id = post["user_id"]
        if user_id not in users:
            users[user_id] = {
                "user_id": user_id,
                "username": post.get("user_name") or f"user_{user_id[:10]}",
            }

        hashtags = parse_json_list(post.get("hashtags"))
        categories = parse_json_list(post.get("categories"))
        all_tag_names = list(dict.fromkeys(hashtags + categories))

        pin_id = post["post_id"]
        pin_obj = {
            "pin_id": pin_id,
            "image_url": post["image_video_url"],
            "title": post["title"],
            # Rating simulado (1.0 a 5.0) para ordenamiento en RF-17
            "rating": round(rng.uniform(1.0, 5.0), 2),
        }
        pins.append(pin_obj)
        pins_by_author.setdefault(user_id, []).append((pin_obj, all_tag_names))

        # Relación: Usuario -> PUBLISHES -> Pin
        relationships.append({
            "from_type": "User", "from_id": user_id,
            "rel": "PUBLISHES",
            "to_type": "Pin", "to_id": pin_id,
        })

        for tag_name in all_tag_names:
            tag_id = get_or_create_tag(tag_name)

            # Relación: Pin -> BELONGS -> Tag
            relationships.append({
                "from_type": "Pin", "from_id": pin_id,
                "rel": "BELONGS",
                "to_type": "Tag", "to_id": tag_id,
            })

            # Relación: Usuario -> USES -> Tag (sin duplicados por usuario)
            if (user_id, tag_id) not in uses_pairs:
                uses_pairs.add((user_id, tag_id))
                relationships.append({
                    "from_type": "User", "from_id": user_id,
                    "rel": "USES",
                    "to_type": "Tag", "to_id": tag_id,
                })

        # Jerarquía de categorías: Tag (subcategoría) -> RELATED -> Tag (categoría padre)
        # Vincula hashtags hacia la categoría principal y encadena categorías entre sí (RF-22 y RF-23)
        if categories:
            cat_ids = [get_or_create_tag(c) for c in categories]
            for i in range(len(cat_ids) - 1):
                # Subcategoría -> Categoría padre
                related_pairs.add((cat_ids[i + 1], cat_ids[i]))

            parent_cat_id = cat_ids[-1]
            for h in hashtags:
                h_id = get_or_create_tag(h)
                if h_id != parent_cat_id:
                    related_pairs.add((h_id, parent_cat_id))

    # Asegurar árbol raíz de 3 niveles para garantizar saltos >= 3 en RF-22 y RF-23
    root_general_id = get_or_create_tag("General")
    root_lifestyle_id = get_or_create_tag("Estilo de Vida")
    related_pairs.add((root_lifestyle_id, root_general_id))

    for tag_obj in list(tags.values()):
        tid = tag_obj["tag_id"]
        # Si un tag no tiene padre aún y no es raíz, conectarlo a "Estilo de Vida"
        has_parent = any(child == tid for child, _ in related_pairs)
        if not has_parent and tid not in (root_general_id, root_lifestyle_id):
            related_pairs.add((tid, root_lifestyle_id))

    for child_id, parent_id in related_pairs:
        relationships.append({
            "from_type": "Tag", "from_id": child_id,
            "rel": "RELATED",
            "to_type": "Tag", "to_id": parent_id,
        })

    # 2. Construir Boards y relaciones OWNS / THEMED_ON (equivalente a build_boards en Mongo)
    board_tags_map = {}  # board_id -> set(tag_id)
    for n, (author_id, author_items) in enumerate(pins_by_author.items(), start=1):
        author_tag_names = list(dict.fromkeys(
            tag for _, tag_list in author_items for tag in tag_list
        ))[:5]

        board_id = make_uuid(f"board:{author_id}:{n}")
        boards.append({
            "board_id": board_id,
            "board_name": f"Tablero de prueba {n}",
            "creator_id": author_id,
        })

        # Relación: Usuario -> OWNS -> Board
        relationships.append({
            "from_type": "User", "from_id": author_id,
            "rel": "OWNS",
            "to_type": "Board", "to_id": board_id,
        })

        board_tags_map[board_id] = set()
        for t_name in author_tag_names:
            t_id = get_or_create_tag(t_name)
            board_tags_map[board_id].add(t_id)
            # Relación: Board -> THEMED_ON -> Tag
            relationships.append({
                "from_type": "Board", "from_id": board_id,
                "rel": "THEMED_ON",
                "to_type": "Tag", "to_id": t_id,
            })

    # 3. Construir red social y preferencias: FOLLOWS, LIKES y SUBSCRIBED
    user_ids = sorted(users.keys())
    all_tag_ids = [t["tag_id"] for t in tags.values()]
    follows_pairs = set()

    for uid in user_ids:
        # FOLLOWS: cada usuario sigue entre 3 y 6 usuarios distintos (RF-19, RF-20, RF-21, RF-24)
        candidates = [other for other in user_ids if other != uid]
        if candidates:
            followed = rng.sample(candidates, k=min(len(candidates), rng.randint(3, 6)))
            for target_id in followed:
                follows_pairs.add((uid, target_id))
                # 40% de probabilidad de seguimiento mutuo para RF-20
                if rng.random() < 0.4:
                    follows_pairs.add((target_id, uid))

        # LIKES: cada usuario sigue entre 5 y 10 tags (RF-17, RF-18, RF-21, RF-23, RF-24)
        if all_tag_ids:
            liked_tags = rng.sample(all_tag_ids, k=min(len(all_tag_ids), rng.randint(5, 10)))
            for tid in liked_tags:
                relationships.append({
                    "from_type": "User", "from_id": uid,
                    "rel": "LIKES",
                    "to_type": "Tag", "to_id": tid,
                })

        # SUBSCRIBED: cada usuario se suscribe a 2-4 tableros que no son suyos (RF-19)
        other_boards = [b["board_id"] for b in boards if b["creator_id"] != uid]
        if other_boards:
            subscribed = rng.sample(other_boards, k=min(len(other_boards), rng.randint(2, 4)))
            for bid in subscribed:
                relationships.append({
                    "from_type": "User", "from_id": uid,
                    "rel": "SUBSCRIBED",
                    "to_type": "Board", "to_id": bid,
                })

    for src_id, dst_id in follows_pairs:
        relationships.append({
            "from_type": "User", "from_id": src_id,
            "rel": "FOLLOWS",
            "to_type": "User", "to_id": dst_id,
        })

    return list(users.values()), list(tags.values()), pins, boards, relationships


def populate_dgraph():
    rows = read_csv_rows()
    users, tags, pins, boards, relationships = build_graph_data(rows)

    for user in users:
        post_to_dgraph("/users", user, f"user {user['user_id']}")

    for tag in tags:
        post_to_dgraph("/tags", tag, f"tag {tag['tag_id']}")

    for pin in pins:
        post_to_dgraph("/pins", pin, f"pin {pin['pin_id']}")

    for board in boards:
        post_to_dgraph("/boards", board, f"board {board['board_id']}")

    for rel in relationships:
        post_to_dgraph(
            "/relationships",
            rel,
            f"{rel['from_id']} -[{rel['rel']}]-> {rel['to_id']}",
        )
