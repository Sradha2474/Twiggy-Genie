"""Unit tests for Argon2 password hashing, JWT security, and dataset seed parsing."""

import base64
import json
from datetime import UTC, datetime, timedelta

import jwt
import pytest

from app.core.config import get_settings
from app.core.exceptions import UnauthorizedError
from app.core.security import (
    create_access_token,
    decode_access_token,
    hash_password,
    verify_password,
)
from app.scripts.seed import load_dataset_records


def test_argon2_hash_and_verify() -> None:
    pw = "SecureOrder!2026"
    hashed = hash_password(pw)
    assert hashed != pw
    assert hashed.startswith("$argon2id$")
    assert verify_password(pw, hashed) is True
    assert verify_password("wrong-password", hashed) is False


def test_jwt_round_trip_preserves_identity_and_eval_flag() -> None:
    token = create_access_token(user_id="user-123", is_eval_user=True, expires_minutes=15)
    payload = decode_access_token(token)
    assert payload.user_id == "user-123"
    assert payload.is_eval_user is True
    assert payload.expires_at > payload.issued_at


def test_jwt_rejects_expired_token() -> None:
    settings = get_settings()
    past = datetime.now(UTC) - timedelta(minutes=10)
    expired = jwt.encode(
        {
            "sub": "user-123",
            "type": "access",
            "iat": int((past - timedelta(minutes=5)).timestamp()),
            "exp": int(past.timestamp()),
        },
        settings.jwt_secret_key,
        algorithm=settings.jwt_algorithm,
    )
    with pytest.raises(UnauthorizedError, match="expired"):
        decode_access_token(expired)


def test_jwt_rejects_tampered_signature() -> None:
    token = create_access_token(user_id="user-alice")
    header, payload, sig = token.split(".")
    # Flip last character of signature
    bad_sig = sig[:-1] + ("A" if sig[-1] != "A" else "B")
    with pytest.raises(UnauthorizedError, match="Invalid"):
        decode_access_token(f"{header}.{payload}.{bad_sig}")


def test_jwt_rejects_alg_none_attack() -> None:
    now = datetime.now(UTC)
    header = base64.urlsafe_b64encode(
        json.dumps({"alg": "none", "typ": "JWT"}).encode()
    ).rstrip(b"=").decode()
    body = base64.urlsafe_b64encode(
        json.dumps(
            {
                "sub": "attacker",
                "type": "access",
                "iat": int(now.timestamp()),
                "exp": int((now + timedelta(hours=1)).timestamp()),
            }
        ).encode()
    ).rstrip(b"=").decode()
    with pytest.raises(UnauthorizedError):
        decode_access_token(f"{header}.{body}.")


def test_load_dataset_records_matches_exact_twiggy_dataset() -> None:
    settings = get_settings()
    restaurants, dishes = load_dataset_records(settings.resolved_dataset_path)

    assert len(restaurants) == 120
    assert len(dishes) == 3000

    # Evaluator-referenced IDs must stay intact.
    rest_ids = {r["id"] for r in restaurants}
    dish_ids = {d["id"] for d in dishes}
    assert "R001" in rest_ids
    assert "R120" in rest_ids
    assert "D0001" in dish_ids
    assert "D3000" in dish_ids

    # Dataset-specific invariants verified by audit.
    assert sum(1 for r in restaurants if not r["is_open"]) == 9
    assert all(0 <= d["spice_level"] <= 5 for d in dishes)
    assert all(d["price_inr"] > 0 for d in dishes)
    assert all(d["restaurant_id"] in rest_ids for d in dishes)
