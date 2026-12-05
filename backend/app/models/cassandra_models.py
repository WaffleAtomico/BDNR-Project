"""
Models for the Cassandra router.

These are intentionally small and generic: this project is still deciding
which queries it needs, so the API exposes a few concrete endpoints plus a
generic escape hatch (raw / parameterized CQL).
"""

from datetime import datetime
from typing import Any
from uuid import UUID

from pydantic import BaseModel, Field

# ---------------------------------------------------------------------------
# Generic requests (placeholder helpers)
# ---------------------------------------------------------------------------

class CassandraQuery(BaseModel):
    """Execute any parameterized CQL statement."""

    query: str = Field(..., description="CQL statement using ? placeholders")
    params: list[Any] | None = Field(
        default=None, description="Values for the ? placeholders, in order"
    )


class CassandraInsert(BaseModel):
    """Insert one row built from a dict, without writing CQL by hand."""

    table: str = Field(..., description="Table name inside the configured keyspace")
    data: dict[str, Any] = Field(..., description="Column name -> value")


# ---------------------------------------------------------------------------
# Concrete domain models (MVP)
# ---------------------------------------------------------------------------

class EventCreate(BaseModel):
    """A user interaction: view, click, like, save, search, ..."""

    user_id: str
    event_type: str = Field(..., examples=["view", "click", "like", "save", "search"])
    target_type: str | None = Field(default="post", examples=["post", "board", "user"])
    target_id: str | None = None
    metadata: dict[str, str] = Field(default_factory=dict)
    event_time: datetime | None = None
    event_id: str | None = None


class ReactionUpdate(BaseModel):
    """Cambia el like/save de un usuario en un pin. None = no tocar ese campo."""

    user_id: str
    liked: bool | None = None
    saved: bool | None = None


class SearchEventCreate(BaseModel):
    """Convenience wrapper around EventCreate for search events."""

    user_id: str
    query: str
    metadata: dict[str, str] = Field(default_factory=dict)
    event_time: datetime | None = None


class ProfileCreate(BaseModel):
    profile_id: str
    url: str | None = None
    profile_picture: str | None = None
    name: str | None = None
    nickname: str | None = None
    website: str | None = None
    bio: str | None = None
    following_count: int | None = 0
    follower_count: int | None = 0
    boards_num: int | None = 0
    last_updated: datetime | None = None
    country_code: str | None = None
    saved: str | None = None
    posts_page_url: str | None = None
    discovery_input: str | None = None


class PostCreate(BaseModel):
    post_id: str
    url: str | None = None
    title: str | None = None
    content: str | None = None
    date_posted: datetime | None = None
    user_name: str | None = None
    user_url: str | None = None
    user_id: str | None = None
    followers: int | None = 0
    likes: int | None = 0
    categories: list[str] = Field(default_factory=list)
    source: str | None = None
    attached_files: list[str] = Field(default_factory=list)
    image_video_url: str | None = None
    video_length: float | None = 0
    hashtags: list[str] = Field(default_factory=list)
    comments_num: int | None = 0
    comments: list[str] = Field(default_factory=list)
    discovery_input: str | None = None
    post_type: str | None = None


# ---------------------------------------------------------------------------
# Activity / interaction tables
# ---------------------------------------------------------------------------

class UserEventByTypeCreate(BaseModel):
    user_id: UUID
    event_type: str
    date: datetime | None = None
    pin_id: UUID | None = None
    board_id: UUID | None = None


class UserSearchHistoryCreate(BaseModel):
    user_id: UUID
    search_query: str
    date: datetime | None = None


class InteractionActivityCreate(BaseModel):
    creator_id: UUID
    pin_id: str | None = None
    user_interactor_id: UUID | None = None
    action_type: str | None = None
    date: datetime | None = None


class UserActivityCreate(BaseModel):
    user_id: UUID
    event_type: str
    pin_id: UUID | None = None
    board_id: UUID | None = None
    date: datetime | None = None


class BoardEventCreate(BaseModel):
    user_id: UUID
    event_type: str
    board_name: str | None = None
    board_id: UUID | None = None
    original_board_id: UUID | None = None
    new_board_id: UUID | None = None
    source_author_id: UUID | None = None
    date: datetime | None = None


class CategoryInteractionCreate(BaseModel):
    user_id: UUID
    category_tag: str
    interaction_level: int = 0
    board_id: UUID | None = None
    date: datetime | None = None


# ---------------------------------------------------------------------------
# Responses
# ---------------------------------------------------------------------------

class CassandraResponse(BaseModel):
    success: bool = True
    message: str | None = None
    data: Any = None
    count: int | None = None
