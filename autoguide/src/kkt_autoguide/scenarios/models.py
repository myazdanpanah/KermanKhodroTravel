"""Scenario data contract (validated with Pydantic)."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator


class Target(BaseModel):
    model_config = ConfigDict(extra="forbid")

    role: str | None = None
    name: str | None = None
    exact: bool | None = None
    label: str | None = None
    placeholder: str | None = None
    text: str | None = None
    testid: str | None = None
    css: str | None = None

    @model_validator(mode="after")
    def _need_one(self):
        if not any([self.role, self.label, self.placeholder, self.text, self.testid, self.css]):
            raise ValueError("target needs role+name, label, placeholder, text, testid or css")
        if self.role and not self.name:
            raise ValueError("target with role also needs name")
        return self

    def describe(self) -> str:
        if self.label:
            return f"فیلد «{self.label}»"
        if self.placeholder:
            return f"فیلد «{self.placeholder}»"
        if self.role == "button":
            return f"دکمه «{self.name}»"
        if self.role == "heading":
            return f"عنوان «{self.name}»"
        if self.role == "link":
            return f"پیوند «{self.name}»"
        if self.text:
            return f"گزینه «{self.text}»"
        if self.name:
            return f"«{self.name}»"
        return "عنصر هدف"


class Verify(BaseModel):
    model_config = ConfigDict(extra="forbid")

    visible: Target | None = None
    hidden: Target | None = None
    url_pattern: str | None = None
    url_not_pattern: str | None = None


class Capture(BaseModel):
    model_config = ConfigDict(extra="forbid")

    screenshot: bool = True
    highlight: bool = True


class Setup(BaseModel):
    """Actions that prepare the session before recorded guide steps."""

    model_config = ConfigDict(extra="forbid")

    # Log in silently (not recorded in the video); the guide starts at the launcher.
    login: bool = False


class Step(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str = Field(pattern=r"^[a-z0-9_]+$")
    action: Literal["navigate", "click", "fill", "select", "press", "expect", "wait", "scroll", "upload"]
    target: Target | None = None
    value: str | None = None
    value_ref: str | None = None
    narration: str | None = None
    wait_ms: int = 0
    verify: Verify | None = None
    capture: Capture = Field(default_factory=Capture)
    fixture_ref: str | None = None

    @model_validator(mode="after")
    def _check_action(self):
        if self.action == "navigate" and not (self.value or self.value_ref):
            raise ValueError(f"step {self.id}: navigate needs value or value_ref")
        if self.action in {"click", "fill", "select", "press", "expect", "upload"} and not self.target:
            raise ValueError(f"step {self.id}: {self.action} needs target")
        if self.action == "fill" and self.value is None and not self.value_ref:
            raise ValueError(f"step {self.id}: fill needs value or value_ref")
        if self.action == "upload" and not self.value:
            raise ValueError(f"step {self.id}: upload needs value (file path)")
        if self.action == "scroll" and self.target is None and self.value is None:
            raise ValueError(f"step {self.id}: scroll needs target or value (up/down/pixels)")
        return self


class Audience(BaseModel):
    model_config = ConfigDict(extra="forbid")

    roles: list[str] = Field(min_length=1)


class VideoOutputs(BaseModel):
    model_config = ConfigDict(extra="forbid")

    narrated: bool = True
    subtitle_only: bool = True


class Scenario(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str = Field(pattern=r"^[a-z0-9]+(\.[a-z0-9-]+)+$")
    title: str
    module: str
    description: str = ""
    goal: str = ""
    audience: Audience
    setup: Setup = Field(default_factory=Setup)
    actor_role: str | None = None
    preconditions: list[str] = Field(default_factory=list)
    expected_result: str = ""
    common_errors: list[dict[str, str]] = Field(default_factory=list)
    security_note: str = ""
    video: VideoOutputs = Field(default_factory=VideoOutputs)
    steps: list[Step] = Field(min_length=2)

    @model_validator(mode="after")
    def _actor_role(self):
        if self.actor_role and self.actor_role not in self.audience.roles:
            raise ValueError(f"scenario {self.id}: actor_role {self.actor_role} is not in audience.roles")
        return self

    @model_validator(mode="after")
    def _unique_steps(self):
        ids = [s.id for s in self.steps]
        if len(ids) != len(set(ids)):
            raise ValueError(f"scenario {self.id}: duplicate step ids")
        return self
