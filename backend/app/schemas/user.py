"""User and team membership schemas."""

from __future__ import annotations

import uuid
from datetime import datetime

from pydantic import BaseModel, EmailStr, Field, validator

from app.constants.department import DEPARTMENTS
from app.constants.position import normalize_position
from app.constants.role import validate_canonical_role_keys


class PositionOptionResponse(BaseModel):
    title: str
    divisions: list[str] = []
    workbook_departments: list[str] = []
    is_policy_only: bool = False


class RoleOptionResponse(BaseModel):
    key: str
    name: str
    label: str
    description: str
    department_restrictions: list[str] | None = None


class UserCreate(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8)
    full_name: str = Field(min_length=1, max_length=255)
    department: str | None = None
    position: str | None = Field(default=None, max_length=150)
    role_keys: list[str] = Field(default_factory=list)
    team_ids: list[uuid.UUID] = Field(default_factory=list)


    @validator("department")
    def department_must_be_known(cls, v):
        if v is not None and v not in DEPARTMENTS:
            raise ValueError("Invalid department")
        return v

    @validator("position")
    def position_must_be_known(cls, v):
        return normalize_position(v)

    @validator("role_keys")
    def role_keys_must_be_canonical(cls, v):
        return validate_canonical_role_keys(v, allow_empty=False)

class UserUpdate(BaseModel):
    full_name: str | None = None
    display_name: str | None = None
    phone: str | None = None
    department: str | None = None
    position: str | None = Field(default=None, max_length=150)
    is_active: bool | None = None
    role: str | None = None
    role_keys: list[str] | None = None
    team_access: list[str] | None = None
    team_ids: list[uuid.UUID] | None = None

    @validator("department")
    def department_must_be_known(cls, v):
        if v is not None and v not in DEPARTMENTS:
            raise ValueError("Invalid department")
        return v

    @validator("position")
    def position_must_be_known(cls, v):
        return normalize_position(v)

    @validator("role")
    def role_must_be_canonical(cls, v):
        if v is None:
            return v
        validated = validate_canonical_role_keys([v], allow_empty=False)
        return validated[0]

    @validator("role_keys")
    def role_keys_must_be_canonical(cls, v):
        if v is None:
            return v
        return validate_canonical_role_keys(v, allow_empty=False)


class UserResponse(BaseModel):
    id: uuid.UUID
    email: str
    full_name: str
    display_name: str | None = None
    phone: str | None = None
    department: str | None = None
    position: str | None = None
    is_active: bool
    is_verified: bool
    roles: list[str] = []
    team_access: list[str] = []
    requested_role: str | None = None
    invitation_pending: bool = False
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class UserInvitationCreateRequest(BaseModel):
    email: EmailStr
    full_name: str = Field(min_length=1, max_length=255)
    position: str | None = Field(default=None, max_length=150)
    department: str | None = None
    role_keys: list[str] = Field(default_factory=list)
    team_access: list[str] = Field(default_factory=list)
    team_ids: list[uuid.UUID] = Field(default_factory=list)
    expires_in_hours: int = Field(default=48, ge=1, le=168)
    resend: bool = False

    @validator("department")
    def department_must_be_known(cls, v):
        if v is not None and v not in DEPARTMENTS:
            raise ValueError("Invalid department")
        return v

    @validator("position")
    def position_must_be_known(cls, v):
        return normalize_position(v)

    @validator("role_keys")
    def role_keys_must_be_canonical(cls, v):
        return validate_canonical_role_keys(v, allow_empty=True)


class UserInvitationResponse(BaseModel):
    invitation_id: uuid.UUID
    user: UserResponse
    expires_at: datetime
    email_sent: bool = True
    role_pending: bool = True
    message: str


class AppearancePreferences(BaseModel):
    theme_mode: str = Field(default="system", description="light | dark | system")
    accent_theme: str = Field(
        default="crbcl",
        description="crbcl | burgundy | earth | forest | prairie | ocean | teal | neutral | pink | light-pink | purple | light-purple | sky-blue | yellow",
    )
    density: str = Field(default="comfortable", description="comfortable | compact")
    sidebar_collapsed: bool = Field(default=False)
    card_radius: str = Field(default="rounded", description="rounded | subtle")
    reduced_motion: bool = Field(default=False)
    high_contrast: bool = Field(default=False)
    default_landing_dashboard: str | None = Field(default=None, max_length=60)

    @validator("theme_mode")
    def validate_theme_mode(cls, v):
        allowed = {"light", "dark", "system"}
        if v not in allowed:
            raise ValueError(f"Invalid theme_mode: {v}. Must be one of {allowed}")
        return v

    @validator("accent_theme")
    def validate_accent_theme(cls, v):
        if isinstance(v, str):
            v = v.lower().strip().replace("_", "-")
        allowed = {
            "crbcl",
            "burgundy",
            "earth",
            "forest",
            "prairie",
            "ocean",
            "teal",
            "neutral",
            "pink",
            "light-pink",
            "purple",
            "light-purple",
            "sky-blue",
            "yellow",
        }
        if v not in allowed:
            raise ValueError(f"Invalid accent_theme: {v}. Must be one of {allowed}")
        return v

    @validator("density")
    def validate_density(cls, v):
        allowed = {"comfortable", "compact"}
        if v not in allowed:
            raise ValueError(f"Invalid density: {v}. Must be one of {allowed}")
        return v

    @validator("card_radius")
    def validate_card_radius(cls, v):
        allowed = {"rounded", "subtle"}
        if v not in allowed:
            raise ValueError(f"Invalid card_radius: {v}. Must be one of {allowed}")
        return v

    @validator("default_landing_dashboard")
    def validate_dashboard_path(cls, v):
        if v is None:
            return None
        v = v.strip()
        if not v:
            return None
        if not v.startswith("/") or v.startswith("//") or ".." in v:
            raise ValueError("Invalid landing dashboard path: must be relative root path")
        if any(c in v for c in "<>'\"\\;`\n\r"):
            raise ValueError("Disallowed characters in landing dashboard path")
        return v


class UserPreferencesPayload(BaseModel):
    appearance: AppearancePreferences = Field(default_factory=AppearancePreferences)
    dashboard_widgets: list[dict[str, object]] | None = None

    model_config = {"extra": "forbid"}


class UserPreferencesResponse(BaseModel):
    appearance: AppearancePreferences
    dashboard_widgets: list[dict[str, object]] = []
