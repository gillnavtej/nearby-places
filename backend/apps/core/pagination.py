"""Opaque keyset cursors: stable while data changes, no OFFSET (NB-7)."""

import base64
import json

from rest_framework import serializers


def encode_cursor(values):
    return base64.urlsafe_b64encode(json.dumps(values).encode()).decode().rstrip("=")


def decode_cursor(token):
    if not token:
        return None
    try:
        padded = token + "=" * (-len(token) % 4)
        values = json.loads(base64.urlsafe_b64decode(padded.encode()))
        if not isinstance(values, list):
            raise ValueError
        return values
    except Exception as exc:
        raise serializers.ValidationError({"cursor": ["Invalid cursor."]}) from exc
