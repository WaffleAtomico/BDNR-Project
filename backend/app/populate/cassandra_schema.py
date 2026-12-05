"""
CQL schema for the Cassandra part of the project.

Cassandra is used here for the event / interaction flow (views, clicks,
likes, searches) plus a few read-oriented copies of the Pinterest data so
queries can be served without scanning.

The tables are deliberately simple. Add new tables here as new access
patterns appear, then run: POST /cassandra/schema/init
"""

KEYSPACE = "pinterest"

# Se crea también bajo demanda desde el router, para que las reacciones
# funcionen aunque no se haya corrido POST /cassandra/schema/init.
REACTIONS_BY_USER = """
CREATE TABLE IF NOT EXISTS reactions_by_user (
    user_id    text,
    pin_id     text,
    liked      boolean,
    saved      boolean,
    updated_at timestamp,
    PRIMARY KEY ((user_id), pin_id)
)
"""

SCHEMA_STATEMENTS = [
    # ------------------------------------------------------------------
    # Pinterest profile data (from Pinterest-profiles.csv)
    # ------------------------------------------------------------------
    """
    CREATE TABLE IF NOT EXISTS profiles_by_id (
        profile_id      text PRIMARY KEY,
        url             text,
        profile_picture text,
        name            text,
        nickname        text,
        website         text,
        bio             text,
        following_count int,
        follower_count  int,
        boards_num      int,
        last_updated    timestamp,
        country_code    text,
        saved           text,
        posts_page_url  text,
        discovery_input text
    )
    """,
    # ------------------------------------------------------------------
    # Pinterest post data (from Pinterest-posts.csv)
    # ------------------------------------------------------------------
    """
    CREATE TABLE IF NOT EXISTS posts_by_id (
        post_id         text PRIMARY KEY,
        url             text,
        title           text,
        content         text,
        date_posted     timestamp,
        user_name       text,
        user_url        text,
        user_id         text,
        followers       int,
        likes           int,
        categories      list<text>,
        source          text,
        attached_files  list<text>,
        image_video_url text,
        video_length    double,
        hashtags        list<text>,
        comments_num    int,
        comments        list<text>,
        discovery_input text,
        post_type       text
    )
    """,
    # Posts grouped by author, newest first.
    """
    CREATE TABLE IF NOT EXISTS posts_by_user (
        user_id         text,
        date_posted     timestamp,
        post_id         text,
        title           text,
        image_video_url text,
        post_type       text,
        PRIMARY KEY ((user_id), date_posted, post_id)
    ) WITH CLUSTERING ORDER BY (date_posted DESC, post_id ASC)
    """,
    # ------------------------------------------------------------------
    # Event flow for the recommendation system
    # ------------------------------------------------------------------
    """
    CREATE TABLE IF NOT EXISTS events_by_user (
        user_id     text,
        event_time  timestamp,
        event_id    text,
        event_type  text,
        target_type text,
        target_id   text,
        metadata    map<text, text>,
        PRIMARY KEY ((user_id), event_time, event_id)
    ) WITH CLUSTERING ORDER BY (event_time DESC, event_id ASC)
    """,
    # Recent events of one type on one day (partition key: type + day).
    """
    CREATE TABLE IF NOT EXISTS events_by_type_day (
        event_type  text,
        day         text,
        event_time  timestamp,
        event_id    text,
        user_id     text,
        target_type text,
        target_id   text,
        metadata    map<text, text>,
        PRIMARY KEY ((event_type, day), event_time, event_id)
    ) WITH CLUSTERING ORDER BY (event_time DESC, event_id ASC)
    """,
    # ------------------------------------------------------------------
    # Activity / interaction tables
    # ------------------------------------------------------------------
    """
    CREATE TABLE IF NOT EXISTS user_events_by_type (
        user_id    uuid,
        event_type text,
        date       timestamp,
        pin_id     uuid,
        board_id   uuid,
        PRIMARY KEY ((user_id, event_type), date)
    ) WITH CLUSTERING ORDER BY (date DESC)
    """,
    """
    CREATE TABLE IF NOT EXISTS user_search_history (
        user_id      uuid,
        date         timestamp,
        search_query text,
        PRIMARY KEY ((user_id), date)
    ) WITH CLUSTERING ORDER BY (date DESC)
    """,
    """
    CREATE TABLE IF NOT EXISTS interaction_activity (
        creator_id         uuid,
        date               timestamp,
        pin_id             text,
        user_interactor_id uuid,
        action_type        text,
        PRIMARY KEY ((creator_id), date)
    ) WITH CLUSTERING ORDER BY (date DESC)
    """,
    """
    CREATE TABLE IF NOT EXISTS user_activity (
        user_id    uuid,
        date       timestamp,
        event_type text,
        pin_id     uuid,
        board_id   uuid,
        PRIMARY KEY ((user_id), date)
    ) WITH CLUSTERING ORDER BY (date DESC)
    """,
    """
    CREATE TABLE IF NOT EXISTS board_events (
        user_id          uuid,
        event_type       text,
        date             timestamp,
        board_name       text,
        board_id         uuid,
        original_board_id uuid,
        new_board_id     uuid,
        source_author_id uuid,
        PRIMARY KEY ((user_id, event_type), date)
    ) WITH CLUSTERING ORDER BY (date DESC)
    """,
    # Estado actual de likes/saves de un pin. Partición por pin para contar
    # y saber si un usuario ya reaccionó sin recorrer toda la tabla.
    """
    CREATE TABLE IF NOT EXISTS reactions_by_pin (
        pin_id     text,
        user_id    text,
        liked      boolean,
        saved      boolean,
        updated_at timestamp,
        PRIMARY KEY ((pin_id), user_id)
    )
    """,
    # Copia de reactions_by_pin particionada por usuario, para listar sus
    # me gusta / guardados sin recorrer todas las particiones de pin.
    REACTIONS_BY_USER,
    """
    CREATE TABLE IF NOT EXISTS category_interactions (
        user_id           uuid,
        date              timestamp,
        board_id          uuid,
        category_tag      text,
        interaction_level int,
        PRIMARY KEY ((user_id), date)
    ) WITH CLUSTERING ORDER BY (date DESC)
    """,
]

# Convenience list of the tables this schema owns.
TABLES = [
    "profiles_by_id",
    "posts_by_id",
    "posts_by_user",
    "events_by_user",
    "events_by_type_day",
    "user_events_by_type",
    "user_search_history",
    "interaction_activity",
    "user_activity",
    "board_events",
    "category_interactions",
    "reactions_by_pin",
    "reactions_by_user",
]


def apply_schema(conn) -> None:
    """Create the keyspace and every table (idempotent)."""
    conn.create_keyspace()
    for statement in SCHEMA_STATEMENTS:
        conn.session.execute(statement)
