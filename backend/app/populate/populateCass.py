"""
Populate Cassandra with the Pinterest CSV data.

Usage (from the `backend` directory, with the backend container running):

    docker compose exec backend python -m app.populate.populateCass

Optional flags:

    --dataset-dir PATH   folder with Pinterest-profiles.csv / Pinterest-posts.csv
    --limit N            only load the first N rows of each CSV
    --skip-schema        do not create the keyspace/tables first
    --skip-profiles      skip profiles
    --skip-posts         skip posts

The inserts are plain Cassandra upserts, so running the script twice is safe
unless the CSV changes.
"""

import argparse
import csv
import json
import random
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
from uuid import uuid4

# Allow running as `python app/populate/populateCass.py` from `backend/`.
BACKEND_DIR = Path(__file__).resolve().parents[2]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.lib.con_cass import cass_conn
from app.populate.cassandra_schema import apply_schema

DEFAULT_DATASET_DIR = Path(__file__).resolve().parent / "data"

PROFILE_COLUMNS = [
    "profile_id",
    "url",
    "profile_picture",
    "name",
    "nickname",
    "website",
    "bio",
    "following_count",
    "follower_count",
    "boards_num",
    "last_updated",
    "country_code",
    "saved",
    "posts_page_url",
    "discovery_input",
]

POST_COLUMNS = [
    "post_id",
    "url",
    "title",
    "content",
    "date_posted",
    "user_name",
    "user_url",
    "user_id",
    "followers",
    "likes",
    "categories",
    "source",
    "attached_files",
    "image_video_url",
    "video_length",
    "hashtags",
    "comments_num",
    "comments",
    "discovery_input",
    "post_type",
]


# ---------------------------------------------------------------------------
# Small parsing helpers for the messy CSV values
# ---------------------------------------------------------------------------

def clean(value):
    """Return None for empty/'null' values, otherwise the stripped string."""
    if value is None:
        return None
    value = value.strip()
    if not value or value.lower() == "null":
        return None
    return value


def to_int(value, default=0):
    value = clean(value)
    if value is None:
        return default
    try:
        return int(float(value.strip('"')))
    except (TypeError, ValueError):
        return default


def to_float(value, default=0.0):
    value = clean(value)
    if value is None:
        return default
    try:
        return float(value.strip('"'))
    except (TypeError, ValueError):
        return default


def to_datetime(value):
    """Parse the quoted ISO timestamps used by the dataset."""
    value = clean(value)
    if value is None:
        return None
    value = value.strip('"')
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
        return parsed if parsed.tzinfo else parsed.replace(tzinfo=timezone.utc)
    except ValueError:
        return None


def to_list(value):
    value = clean(value)
    if value is None:
        return []
    try:
        parsed = json.loads(value)
    except (TypeError, ValueError):
        return []
    if not isinstance(parsed, list):
        return []
    return [str(item) for item in parsed]


# ---------------------------------------------------------------------------
# CSV row -> Cassandra row
# ---------------------------------------------------------------------------

def profile_row(raw):
    row = {
        "profile_id": clean(raw.get("profile_id")),
        "url": clean(raw.get("url")),
        "profile_picture": clean(raw.get("profile_picture")),
        "name": clean(raw.get("name")),
        "nickname": clean(raw.get("nickname")),
        "website": clean(raw.get("website")),
        "bio": clean(raw.get("bio")),
        "following_count": to_int(raw.get("following_count")),
        "follower_count": to_int(raw.get("follower_count")),
        "boards_num": to_int(raw.get("boards_num")),
        "last_updated": to_datetime(raw.get("last_updated")),
        "country_code": clean(raw.get("country_code")),
        "saved": clean(raw.get("saved")),
        "posts_page_url": clean(raw.get("posts_page_url")),
        "discovery_input": clean(raw.get("discovery_input")),
    }
    return row if row["profile_id"] else None


def post_row(raw):
    row = {
        "post_id": clean(raw.get("post_id")),
        "url": clean(raw.get("url")),
        "title": clean(raw.get("title")),
        "content": clean(raw.get("content")),
        "date_posted": to_datetime(raw.get("date_posted")),
        "user_name": clean(raw.get("user_name")),
        "user_url": clean(raw.get("user_url")),
        "user_id": clean(raw.get("user_id")),
        "followers": to_int(raw.get("followers")),
        "likes": to_int(raw.get("likes")),
        "categories": to_list(raw.get("categories")),
        "source": clean(raw.get("source")),
        "attached_files": to_list(raw.get("attached_files")),
        "image_video_url": clean(raw.get("image_video_url")),
        "video_length": to_float(raw.get("video_length")),
        "hashtags": to_list(raw.get("hashtags")),
        "comments_num": to_int(raw.get("comments_num")),
        "comments": to_list(raw.get("comments")),
        "discovery_input": clean(raw.get("discovery_input")),
        "post_type": clean(raw.get("post_type")),
    }
    return row if row["post_id"] else None


# ---------------------------------------------------------------------------
# Bulk loading
# ---------------------------------------------------------------------------

ACTIVITY_TABLES = [
    "user_events_by_type",
    "user_search_history",
    "interaction_activity",
    "user_activity",
    "board_events",
    "category_interactions",
]

EVENT_TYPES = ["view", "click", "like", "save", "search"]
ACTION_TYPES = ["view", "like", "comment", "share"]
CATEGORIES = ["food", "travel", "fashion", "tech", "art", "sports"]


def has_rows(table):
    return bool(cass_conn.execute_query(f"SELECT * FROM {table} LIMIT 1"))


def fill_activity(limit=100):
    """The CSV has no activity data, so generate random rows for empty tables."""
    targets = [table for table in ACTIVITY_TABLES if not has_rows(table)]
    now = datetime.now(timezone.utc)

    for i in range(limit):
        user_id = uuid4()
        date = now - timedelta(minutes=i)
        rows = {
            "user_events_by_type": {
                "user_id": user_id,
                "event_type": random.choice(EVENT_TYPES),
                "date": date,
                "pin_id": uuid4(),
                "board_id": uuid4(),
            },
            "user_search_history": {
                "user_id": user_id,
                "date": date,
                "search_query": f"search {i}",
            },
            "interaction_activity": {
                "creator_id": user_id,
                "date": date,
                "pin_id": f"pin-{i}",
                "user_interactor_id": uuid4(),
                "action_type": random.choice(ACTION_TYPES),
            },
            "user_activity": {
                "user_id": user_id,
                "date": date,
                "event_type": random.choice(EVENT_TYPES),
                "pin_id": uuid4(),
                "board_id": uuid4(),
            },
            "board_events": {
                "user_id": user_id,
                "event_type": random.choice(EVENT_TYPES),
                "date": date,
                "board_name": f"board {i}",
                "board_id": uuid4(),
                "original_board_id": uuid4(),
                "new_board_id": uuid4(),
                "source_author_id": uuid4(),
            },
            "category_interactions": {
                "user_id": user_id,
                "date": date,
                "board_id": uuid4(),
                "category_tag": random.choice(CATEGORIES),
                "interaction_level": random.randint(1, 5),
            },
        }
        for table in targets:
            cass_conn.insert_row(table, rows[table])

    return {table: limit for table in targets}


def insert_statement(table, columns):
    cols = ", ".join(columns)
    marks = ", ".join("?" for _ in columns)
    return f"INSERT INTO {table} ({cols}) VALUES ({marks})"


def load_profiles(dataset_dir, limit, prepared):
    path = dataset_dir / "Pinterest-profiles.csv"
    if not path.exists():
        print(f"Skipping profiles: {path} not found")
        return 0

    loaded = 0
    with path.open(newline="", encoding="utf-8") as handle:
        for raw in csv.DictReader(handle):
            if limit and loaded >= limit:
                break
            row = profile_row(raw)
            if row is None:
                continue
            cass_conn.session.execute(
                prepared, [row[column] for column in PROFILE_COLUMNS]
            )
            loaded += 1
    return loaded


def load_posts(dataset_dir, limit, prepared_posts, prepared_user_posts):
    path = dataset_dir / "Pinterest-posts.csv"
    if not path.exists():
        print(f"Skipping posts: {path} not found")
        return 0, 0

    loaded = 0
    loaded_by_user = 0
    with path.open(newline="", encoding="utf-8") as handle:
        for raw in csv.DictReader(handle):
            if limit and loaded >= limit:
                break
            row = post_row(raw)
            if row is None:
                continue

            cass_conn.session.execute(
                prepared_posts, [row[column] for column in POST_COLUMNS]
            )
            loaded += 1

            # The by-user copy needs a non-null clustering timestamp.
            if row["user_id"] and row["date_posted"]:
                cass_conn.session.execute(
                    prepared_user_posts,
                    [
                        row["user_id"],
                        row["date_posted"],
                        row["post_id"],
                        row["title"],
                        row["image_video_url"],
                        row["post_type"],
                    ],
                )
                loaded_by_user += 1
    return loaded, loaded_by_user


def populate(
    dataset_dir=DEFAULT_DATASET_DIR,
    limit=0,
    skip_schema=False,
    skip_profiles=False,
    skip_posts=False,
    **_,
):
    """
    Load the Pinterest CSVs into Cassandra.

    Callable from the main populator (app/populate/populate.py) or the CLI.
    Returns a small summary so the orchestrator can report what happened.
    """
    dataset_dir = Path(dataset_dir)
    summary = {"profiles": 0, "posts": 0, "posts_by_user": 0}

    if not skip_schema:
        print(f"Applying Cassandra schema to keyspace '{cass_conn.keyspace}'...")
        apply_schema(cass_conn)

    if not skip_profiles:
        if has_rows("profiles_by_id"):
            print("profiles_by_id already has data, skipping")
        else:
            prepared = cass_conn.session.prepare(
                insert_statement("profiles_by_id", PROFILE_COLUMNS)
            )
            summary["profiles"] = load_profiles(dataset_dir, limit, prepared)
            print(f"Loaded {summary['profiles']} profiles into profiles_by_id")

    if not skip_posts:
        if has_rows("posts_by_id"):
            print("posts_by_id already has data, skipping")
        else:
            prepared_posts = cass_conn.session.prepare(
                insert_statement("posts_by_id", POST_COLUMNS)
            )
            prepared_user_posts = cass_conn.session.prepare(
                insert_statement(
                    "posts_by_user",
                    ["user_id", "date_posted", "post_id", "title", "image_video_url", "post_type"],
                )
            )
            summary["posts"], summary["posts_by_user"] = load_posts(
                dataset_dir, limit, prepared_posts, prepared_user_posts
            )
            print(f"Loaded {summary['posts']} posts into posts_by_id")
            print(f"Loaded {summary['posts_by_user']} rows into posts_by_user")

    summary["activity"] = fill_activity()
    return summary


def main(argv=None):
    parser = argparse.ArgumentParser(description="Populate Cassandra with Pinterest data")
    parser.add_argument("--dataset-dir", type=Path, default=DEFAULT_DATASET_DIR)
    parser.add_argument("--limit", type=int, default=0, help="0 means all rows")
    parser.add_argument("--skip-schema", action="store_true")
    parser.add_argument("--skip-profiles", action="store_true")
    parser.add_argument("--skip-posts", action="store_true")
    args = parser.parse_args(argv)

    summary = populate(
        dataset_dir=args.dataset_dir,
        limit=args.limit,
        skip_schema=args.skip_schema,
        skip_profiles=args.skip_profiles,
        skip_posts=args.skip_posts,
    )
    print(f"Cassandra done: {summary}")


if __name__ == "__main__":
    main()
