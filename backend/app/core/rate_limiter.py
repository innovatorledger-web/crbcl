"""Rate Limiting Middleware & Scoped Endpoint Limiters for sensitive authentication endpoints."""

from __future__ import annotations

import threading
import time
from collections import defaultdict

from fastapi import HTTPException, Request, Response, status
from starlette.middleware.base import BaseHTTPMiddleware, RequestResponseEndpoint


def extract_client_ip(request: Request) -> str:
    """Resolve best-effort client IP without trusting empty headers."""
    forwarded = request.headers.get("x-forwarded-for", "").strip()
    if forwarded:
        first_hop = forwarded.split(",")[0].strip()
        if first_hop:
            return first_hop
    return request.client.host if request.client else "127.0.0.1"


class ScopedRateLimiter:
    """Thread-safe in-memory sliding-window rate limiter for sensitive endpoints."""

    def __init__(self, *, max_requests: int = 15, window_seconds: int = 60, scope: str = "default") -> None:
        self.max_requests = max_requests
        self.window_seconds = window_seconds
        self.scope = scope
        self._buckets: dict[str, list[float]] = defaultdict(list)
        self._lock = threading.Lock()

    def check(self, request: Request) -> None:
        client_ip = extract_client_ip(request)
        now = time.monotonic()
        cutoff = now - self.window_seconds

        with self._lock:
            bucket = self._buckets[client_ip]
            valid = [ts for ts in bucket if ts > cutoff]
            self._buckets[client_ip] = valid
            if len(valid) >= self.max_requests:
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail={
                        "error": {
                            "code": "RATE_LIMIT_EXCEEDED",
                            "message": "Too many requests. Please wait before trying again.",
                        }
                    },
                )
            valid.append(now)

    def reset(self) -> None:
        with self._lock:
            self._buckets.clear()


public_invitation_rate_limiter = ScopedRateLimiter(
    max_requests=15,
    window_seconds=60,
    scope="public_invitation",
)


async def enforce_public_invitation_rate_limit(request: Request) -> None:
    """FastAPI dependency enforcing rate limits on public invitation endpoints."""
    public_invitation_rate_limiter.check(request)


class EndpointRateLimiter(BaseHTTPMiddleware):
    """In-memory rate limiter per IP / User for sensitive authentication and AI endpoints."""

    def __init__(self, app, requests_per_minute: int = 60, sensitive_requests_per_minute: int = 10):
        super().__init__(app)
        self.requests_per_minute = requests_per_minute
        self.sensitive_requests_per_minute = sensitive_requests_per_minute
        self._general_buckets = defaultdict(list)
        self._sensitive_buckets = defaultdict(list)

    async def dispatch(self, request: Request, call_next: RequestResponseEndpoint) -> Response:
        client_ip = extract_client_ip(request)
        now = time.time()
        path = request.url.path

        # Sensitive paths (login, password reset, invitations, OCR processing, AI queries)
        is_sensitive = any(
            p in path
            for p in [
                "/auth/login",
                "/auth/forgot-password",
                "/auth/invitations/",
                "/ask-red-bear/query",
                "/ocr/jobs",
            ]
        )

        bucket = self._sensitive_buckets[client_ip] if is_sensitive else self._general_buckets[client_ip]
        limit = self.sensitive_requests_per_minute if is_sensitive else self.requests_per_minute

        # Prune old window (60s)
        window_start = now - 60
        valid_requests = [t for t in bucket if t > window_start]
        bucket.clear()
        bucket.extend(valid_requests)

        if len(bucket) >= limit:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Rate limit exceeded. Please wait before retrying.",
            )

        bucket.append(now)
        return await call_next(request)
