"""
Cassandra API router.

The concrete endpoints cover the MVP (events + Pinterest data). The
`/query` and `/insert` endpoints are generic placeholders so new access
patterns can be tried without changing the backend every time.

Run POST /cassandra/schema/init once after the container is up.
"""

from datetime import UTC, datetime, timezone
from uuid import UUID, uuid4

from app.lib.con_cass import cass_conn, safe_identifier
from app.models.cassandra_models import (
    BoardEventCreate,
    CassandraInsert,
    CassandraQuery,
    CassandraResponse,
    CategoryInteractionCreate,
    EventCreate,
    InteractionActivityCreate,
    PostCreate,
    ProfileCreate,
    ReactionUpdate,
    SearchEventCreate,
    UserActivityCreate,
    UserEventByTypeCreate,
    UserSearchHistoryCreate,
)
from app.populate.cassandra_schema import REACTIONS_BY_USER, TABLES, apply_schema
from fastapi import APIRouter, HTTPException, Query

router = APIRouter(prefix="/cassandra", tags=["Cassandra"])


def _utc(value: datetime | None = None) -> datetime:
    """Cassandra timestamps are stored in UTC; make sure input is aware."""
    if value is None:
        return datetime.now(UTC)
    if value.tzinfo is None:
        return value.replace(tzinfo=UTC)
    return value.astimezone(UTC)


# ---------------------------------------------------------------------------
# Health / schema
# ---------------------------------------------------------------------------

@router.get("/health")
async def cassandra_health():
    try:
        cass_conn.session.execute("SELECT now() FROM system.local")
        return {"status": "OK", "keyspace": cass_conn.keyspace}
    except Exception as exc:
        raise HTTPException(status_code=503, detail=str(exc))


@router.get("/tables", response_model=CassandraResponse)
async def list_tables():
    try:
        return CassandraResponse(data=cass_conn.get_tables())
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


@router.post("/schema/init", response_model=CassandraResponse)
async def init_schema():
    """Create the keyspace and tables. Safe to call multiple times."""
    try:
        apply_schema(cass_conn)
        return CassandraResponse(
            message="Schema applied", data={"keyspace": cass_conn.keyspace, "tables": TABLES}
        )
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


# ---------------------------------------------------------------------------
# Generic escape hatches (placeholders while the query set is undefined)
# ---------------------------------------------------------------------------

@router.post("/query", response_model=CassandraResponse)
async def run_query(payload: CassandraQuery):
    """Execute any CQL statement. Use ? placeholders and the params list."""
    try:
        rows = cass_conn.execute_query(payload.query, payload.params)
        return CassandraResponse(data=rows, count=len(rows))
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.post("/insert", response_model=CassandraResponse)
async def insert_row(payload: CassandraInsert):
    """Insert one row by table + dict, without writing CQL."""
    try:
        cass_conn.insert_row(payload.table, payload.data)
        return CassandraResponse(message=f"Row inserted into {payload.table}")
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.get("/rows/{table}", response_model=CassandraResponse)
async def read_rows(table: str, limit: int = Query(default=50, ge=1, le=1000)):
    """Read up to `limit` rows from a table (no filtering)."""
    try:
        table = safe_identifier(table)
        rows = cass_conn.execute_query(f"SELECT * FROM {table} LIMIT {int(limit)}")
        return CassandraResponse(data=rows, count=len(rows))
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))


# ---------------------------------------------------------------------------
# Events (recommendation flow)
# ---------------------------------------------------------------------------

@router.post("/events", response_model=CassandraResponse)
async def create_event(event: EventCreate):
    event_time = _utc(event.event_time)
    event_id = event.event_id or uuid4().hex
    row = {
        "user_id": event.user_id,
        "event_time": event_time,
        "event_id": event_id,
        "event_type": event.event_type,
        "target_type": event.target_type,
        "target_id": event.target_id,
        "metadata": event.metadata or {},
    }

    by_day = {**row, "day": event_time.strftime("%Y-%m-%d")}
    try:
        cass_conn.insert_row("events_by_user", row)
        cass_conn.insert_row("events_by_type_day", by_day)
        return CassandraResponse(message="Event created", data=row)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.get("/events/{user_id}", response_model=CassandraResponse)
async def get_user_events(
    user_id: str,
    limit: int = Query(default=50, ge=1, le=1000),
    event_type: str | None = None,
):
    try:
        if event_type:
            # event_type is a regular column, so Cassandra needs ALLOW FILTERING.
            rows = cass_conn.execute_query(
                f"SELECT * FROM events_by_user WHERE user_id = ? AND event_type = ? "
                f"LIMIT {int(limit)} ALLOW FILTERING",
                [user_id, event_type],
            )
        else:
            rows = cass_conn.execute_query(
                f"SELECT * FROM events_by_user WHERE user_id = ? LIMIT {int(limit)}",
                [user_id],
            )
        return CassandraResponse(data=rows, count=len(rows))
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.post("/searches", response_model=CassandraResponse)
async def create_search_event(event: SearchEventCreate):
    """Search events are stored as regular events with event_type='search'."""
    metadata = {**event.metadata, "query": event.query}
    return await create_event(
        EventCreate(
            user_id=event.user_id,
            event_type="search",
            target_type="search",
            target_id=event.query,
            metadata=metadata,
            event_time=event.event_time,
        )
    )


# ---------------------------------------------------------------------------
# Pinterest profiles
# ---------------------------------------------------------------------------

@router.post("/profiles", response_model=CassandraResponse)
async def create_profile(profile: ProfileCreate):
    row = profile.model_dump()
    if row.get("last_updated") is not None:
        row["last_updated"] = _utc(row["last_updated"])
    try:
        cass_conn.insert_row("profiles_by_id", row)
        return CassandraResponse(message="Profile saved", data={"profile_id": profile.profile_id})
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.get("/profiles/{profile_id}", response_model=CassandraResponse)
async def get_profile(profile_id: str):
    try:
        rows = cass_conn.execute_query(
            "SELECT * FROM profiles_by_id WHERE profile_id = ?", [profile_id]
        )
        if not rows:
            raise HTTPException(status_code=404, detail="Profile not found")
        return CassandraResponse(data=rows[0])
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))


# ---------------------------------------------------------------------------
# Pinterest posts
# ---------------------------------------------------------------------------

@router.post("/posts", response_model=CassandraResponse)
async def create_post(post: PostCreate):
    row = post.model_dump()
    if row.get("date_posted") is not None:
        row["date_posted"] = _utc(row["date_posted"])
    try:
        cass_conn.insert_row("posts_by_id", row)
        if row.get("user_id"):
            cass_conn.insert_row(
                "posts_by_user",
                {
                    "user_id": row["user_id"],
                    "date_posted": row.get("date_posted") or _utc(),
                    "post_id": row["post_id"],
                    "title": row.get("title"),
                    "image_video_url": row.get("image_video_url"),
                    "post_type": row.get("post_type"),
                },
            )
        return CassandraResponse(message="Post saved", data={"post_id": post.post_id})
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.get("/posts/{post_id}", response_model=CassandraResponse)
async def get_post(post_id: str):
    try:
        rows = cass_conn.execute_query(
            "SELECT * FROM posts_by_id WHERE post_id = ?", [post_id]
        )
        if not rows:
            raise HTTPException(status_code=404, detail="Post not found")
        return CassandraResponse(data=rows[0])
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.get("/posts/user/{user_id}", response_model=CassandraResponse)
async def get_user_posts(
    user_id: str,
    limit: int = Query(default=50, ge=1, le=1000),
):
    try:
        rows = cass_conn.execute_query(
            f"SELECT * FROM posts_by_user WHERE user_id = ? LIMIT {int(limit)}", [user_id]
        )
        return CassandraResponse(data=rows, count=len(rows))
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))


# ---------------------------------------------------------------------------
# Likes / saves de un pin
# ---------------------------------------------------------------------------

_reactions_by_user_ready = False


def _ensure_reactions_by_user() -> None:
    """Crea la tabla si el schema no se volvió a inicializar tras este cambio."""
    global _reactions_by_user_ready
    if not _reactions_by_user_ready:
        cass_conn.session.execute(REACTIONS_BY_USER)
        _reactions_by_user_ready = True


# shortcut: se lee la partición completa del pin para contar; con millones de
# interacciones por pin habría que llevar contadores aparte.
def _reaction_summary(pin_id: str, user_id: str | None) -> dict:
    rows = cass_conn.execute_query(
        "SELECT user_id, liked, saved FROM reactions_by_pin WHERE pin_id = ?", [pin_id]
    )
    mine = next((row for row in rows if row["user_id"] == user_id), None)
    return {
        "pin_id": pin_id,
        "likes": sum(1 for row in rows if row["liked"]),
        "saves": sum(1 for row in rows if row["saved"]),
        "liked": bool(mine and mine["liked"]),
        "saved": bool(mine and mine["saved"]),
    }


@router.get("/pins/{pin_id}/reactions", response_model=CassandraResponse)
async def get_pin_reactions(pin_id: str, user_id: str | None = None):
    try:
        return CassandraResponse(data=_reaction_summary(pin_id, user_id))
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.post("/pins/{pin_id}/reactions", response_model=CassandraResponse)
async def set_pin_reaction(pin_id: str, reaction: ReactionUpdate):
    try:
        current = _reaction_summary(pin_id, reaction.user_id)
        liked = current["liked"] if reaction.liked is None else reaction.liked
        saved = current["saved"] if reaction.saved is None else reaction.saved
        updated_at = _utc()
        _ensure_reactions_by_user()

        cass_conn.insert_row(
            "reactions_by_pin",
            {
                "pin_id": pin_id,
                "user_id": reaction.user_id,
                "liked": liked,
                "saved": saved,
                "updated_at": updated_at,
            },
        )
        cass_conn.insert_row(
            "reactions_by_user",
            {
                "user_id": reaction.user_id,
                "updated_at": updated_at,
                "pin_id": pin_id,
                "liked": liked,
                "saved": saved,
            },
        )

        # Se registra el evento (flujo de recomendación) solo cuando cambia.
        for changed, event_type in (
            (liked != current["liked"], "like" if liked else "unlike"),
            (saved != current["saved"], "save" if saved else "unsave"),
        ):
            if changed:
                await create_event(
                    EventCreate(
                        user_id=reaction.user_id,
                        event_type=event_type,
                        target_type="post",
                        target_id=pin_id,
                    )
                )

        return CassandraResponse(message="Reacción guardada", data=_reaction_summary(pin_id, reaction.user_id))
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.get("/users/{user_id}/reactions", response_model=CassandraResponse)
async def get_user_reactions(
    user_id: str,
    kind: str = Query("liked", pattern="^(liked|saved)$"),
    limit: int = Query(default=20, ge=1, le=100),
):
    """Pins a los que el usuario dio me gusta o guardó (los más recientes primero)."""
    try:
        _ensure_reactions_by_user()
        rows = cass_conn.execute_query(
            "SELECT pin_id, liked, saved, updated_at FROM reactions_by_user WHERE user_id = ?",
            [user_id],
        )
        matches = [row for row in rows if row[kind]]
        matches.sort(key=lambda row: row["updated_at"].timestamp() if row["updated_at"] else 0, reverse=True)
        matches = matches[:limit]
        return CassandraResponse(data=matches, count=len(matches))
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))


# ---------------------------------------------------------------------------
# Activity / interaction tables
# ---------------------------------------------------------------------------

def _insert_dated(table: str, payload) -> dict:
    row = payload.model_dump()
    row["date"] = _utc(row.get("date"))
    cass_conn.insert_row(table, row)
    return row


def _select(query: str, params: list, limit: int) -> CassandraResponse:
    try:
        rows = cass_conn.execute_query(f"{query} LIMIT {int(limit)}", params)
        return CassandraResponse(data=rows, count=len(rows))
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.post("/user-events-by-type", response_model=CassandraResponse)
async def create_user_event_by_type(event: UserEventByTypeCreate):
    try:
        return CassandraResponse(
            message="Event created", data=_insert_dated("user_events_by_type", event)
        )
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.get("/user-events-by-type/{user_id}/{event_type}", response_model=CassandraResponse)
async def get_user_events_by_type(
    user_id: UUID,
    event_type: str,
    limit: int = Query(default=50, ge=1, le=1000),
):
    return _select(
        "SELECT * FROM user_events_by_type WHERE user_id = ? AND event_type = ?",
        [user_id, event_type],
        limit,
    )


@router.post("/search-history", response_model=CassandraResponse)
async def create_search_history(event: UserSearchHistoryCreate):
    try:
        return CassandraResponse(
            message="Search saved", data=_insert_dated("user_search_history", event)
        )
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.get("/search-history/{user_id}", response_model=CassandraResponse)
async def get_search_history(
    user_id: UUID,
    limit: int = Query(default=50, ge=1, le=1000),
):
    return _select(
        "SELECT * FROM user_search_history WHERE user_id = ?", [user_id], limit
    )


@router.post("/interaction-activity", response_model=CassandraResponse)
async def create_interaction_activity(event: InteractionActivityCreate):
    try:
        return CassandraResponse(
            message="Interaction saved", data=_insert_dated("interaction_activity", event)
        )
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.get("/interaction-activity/{creator_id}", response_model=CassandraResponse)
async def get_interaction_activity(
    creator_id: UUID,
    limit: int = Query(default=50, ge=1, le=1000),
):
    return _select(
        "SELECT * FROM interaction_activity WHERE creator_id = ?", [creator_id], limit
    )


@router.post("/user-activity", response_model=CassandraResponse)
async def create_user_activity(event: UserActivityCreate):
    try:
        return CassandraResponse(
            message="Activity saved", data=_insert_dated("user_activity", event)
        )
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.get("/user-activity/{user_id}", response_model=CassandraResponse)
async def get_user_activity(
    user_id: UUID,
    limit: int = Query(default=50, ge=1, le=1000),
):
    return _select("SELECT * FROM user_activity WHERE user_id = ?", [user_id], limit)


@router.post("/board-events", response_model=CassandraResponse)
async def create_board_event(event: BoardEventCreate):
    try:
        return CassandraResponse(
            message="Board event created", data=_insert_dated("board_events", event)
        )
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.get("/board-events/{user_id}/{event_type}", response_model=CassandraResponse)
async def get_board_events(
    user_id: UUID,
    event_type: str,
    limit: int = Query(default=50, ge=1, le=1000),
):
    return _select(
        "SELECT * FROM board_events WHERE user_id = ? AND event_type = ?",
        [user_id, event_type],
        limit,
    )


@router.post("/category-interactions", response_model=CassandraResponse)
async def create_category_interaction(event: CategoryInteractionCreate):
    try:
        return CassandraResponse(
            message="Category interaction saved",
            data=_insert_dated("category_interactions", event),
        )
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.get("/category-interactions/{user_id}", response_model=CassandraResponse)
async def get_category_interactions(
    user_id: UUID,
    limit: int = Query(default=50, ge=1, le=1000),
):
    return _select(
        "SELECT * FROM category_interactions WHERE user_id = ?", [user_id], limit
    )
