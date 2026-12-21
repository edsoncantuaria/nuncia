"""Verify a Nuncia (Standard Webhooks) request with the standard library only."""

import base64
import hashlib
import hmac
import time


def verify(body: bytes, headers: dict, secret: str, tolerance: int = 300, now: float | None = None) -> None:
    """Raise ValueError when the body, the signature or the timestamp is wrong."""
    msg_id, sent = headers["webhook-id"], headers["webhook-timestamp"]
    if abs((time.time() if now is None else now) - int(sent)) > tolerance:
        raise ValueError("old timestamp")
    key = base64.b64decode(secret.removeprefix("whsec_"))
    mac = hmac.new(key, f"{msg_id}.{sent}.".encode() + body, hashlib.sha256)
    expected = "v1," + base64.b64encode(mac.digest()).decode()
    if not any(hmac.compare_digest(expected, s) for s in headers["webhook-signature"].split()):
        raise ValueError("bad signature")
