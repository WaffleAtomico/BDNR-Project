"""
Models for the Cassandra router.

These are intentionally small and generic: this project is still deciding
which queries it needs, so the API exposes a few concrete endpoints plus a
generic escape hatch (raw / parameterized CQL).
"""

from datetime import datetime
from typing import Any, Dict, List, Optional
from uuid import UUID

from pydantic import BaseModel, Field


# ---------------------------------------------------------------------------
# Generic requests (placeholder helpers)
# ---------------------------------------------------------------------------

class CassandraQuery(BaseModel):
    """Execute any parameterized CQL statement."""

    query: str = Field(..., description="CQL statement using ? placeholders")
    params: Optional[List[Any]] = Field(
        default=None, description="Values for the ? placeholders, in order"
    )


class CassandraInsert(BaseModel):
    """Insert one row built from a dict, without writing CQL by hand."""

    table: str = Field(..., description="Table name inside the configured keyspace")
    data: Dict[str, Any] = Field(..., description="Column name -> value")


# ---------------------------------------------------------------------------
# Concrete domain models (MVP)
# ---------------------------------------------------------------------------

class EventCreate(BaseModel):
    """A user interaction: view, click, like, save, search, ..."""

    user_id: str
    event_type: str = Field(..., examples=["view", "click", "like", "save", "search"])
    target_type: Optional[str] = Field(default="post", examples=["post", "board", "user"])
    target_id: Optional[str] = None
    metadata: Dict[str, str] = Field(default_factory=dict)
    event_time: Optional[datetime] = None
    event_id: Optional[str] = None


class SearchEventCreate(BaseModel):
    """Convenience wrapper around EventCreate for search events."""

    user_id: str
    query: str
    metadata: Dict[str, str] = Field(default_factory=dict)
    event_time: Optional[datetime] = None


class ProfileCreate(BaseModel):
    profile_id: str
    url: Optional[str] = None
    profile_picture: Optional[str] = None
    name: Optional[str] = None
    nickname: Optional[str] = None
    website: Optional[str] = None
    bio: Optional[str] = None
    following_count: Optional[int] = 0
    follower_count: Optional[int] = 0
    boards_num: Optional[int] = 0
    last_updated: Optional[datetime] = None
    country_code: Optional[str] = None
    saved: Optional[str] = None
    posts_page_url: Optional[str] = None
    discovery_input: Optional[str] = None


class PostCreate(BaseModel):
    post_id: str
    url: Optional[str] = None
    title: Optional[str] = None
    content: Optional[str] = None
    date_posted: Optional[datetime] = None
    user_name: Optional[str] = None
    user_url: Optional[str] = None
    user_id: Optional[str] = None
    followers: Optional[int] = 0
    likes: Optional[int] = 0
    categories: List[str] = Field(default_factory=list)
    source: Optional[str] = None
    attached_files: List[str] = Field(default_factory=list)
    image_video_url: Optional[str] = None
    video_length: Optional[float] = 0
    hashtags: List[str] = Field(default_factory=list)
    comments_num: Optional[int] = 0
    comments: List[str] = Field(default_factory=list)
    discovery_input: Optional[str] = None
    post_type: Optional[str] = None


# ---------------------------------------------------------------------------
# Activity / interaction tables
# ---------------------------------------------------------------------------

class UserEventByTypeCreate(BaseModel):
    user_id: UUID
    event_type: str
    date: Optional[datetime] = None
    pin_id: Optional[UUID] = None
    board_id: Optional[UUID] = None


class UserSearchHistoryCreate(BaseModel):
    user_id: UUID
    search_query: str
    date: Optional[datetime] = None


class InteractionActivityCreate(BaseModel):
    creator_id: UUID
    pin_id: Optional[str] = None
    user_interactor_id: Optional[UUID] = None
    action_type: Optional[str] = None
    date: Optional[datetime] = None


class UserActivityCreate(BaseModel):
    user_id: UUID
    event_type: str
    pin_id: Optional[UUID] = None
    board_id: Optional[UUID] = None
    date: Optional[datetime] = None


class BoardEventCreate(BaseModel):
    user_id: UUID
    event_type: str
    board_name: Optional[str] = None
    board_id: Optional[UUID] = None
    original_board_id: Optional[UUID] = None
    new_board_id: Optional[UUID] = None
    source_author_id: Optional[UUID] = None
    date: Optional[datetime] = None


class CategoryInteractionCreate(BaseModel):
    user_id: UUID
    category_tag: str
    interaction_level: int = 0
    board_id: Optional[UUID] = None
    date: Optional[datetime] = None


# ---------------------------------------------------------------------------
# Responses
# ---------------------------------------------------------------------------

class CassandraResponse(BaseModel):
    success: bool = True
    message: Optional[str] = None
    data: Any = None
    count: Optional[int] = None
