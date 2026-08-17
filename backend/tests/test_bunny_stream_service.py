"""Bunny Stream service helpers."""

from io import BytesIO
from unittest.mock import patch
from urllib.error import HTTPError

import pytest
from fastapi import HTTPException

from app.services import bunny_stream_service as bunny


def test_parse_bunny_error_json_message():
    raw = '{"Success":false,"Message":"Authentication has been denied for this request.","StatusCode":401}'
    assert bunny._parse_bunny_error(raw) == "Authentication has been denied for this request."


def test_parse_bunny_error_plain_text():
    assert bunny._parse_bunny_error("upstream timeout") == "upstream timeout"


def test_raise_bunny_http_error_maps_401_to_503():
    exc = HTTPError(
        url="https://video.bunnycdn.com/library/1/videos",
        code=401,
        msg="Unauthorized",
        hdrs=None,
        fp=BytesIO(
            b'{"Success":false,"Message":"Authentication has been denied for this request.","StatusCode":401}'
        ),
    )
    with pytest.raises(HTTPException) as raised:
        bunny._raise_bunny_http_error(exc)
    assert raised.value.status_code == 503
    assert "library-specific API key" in raised.value.detail


@patch("app.services.bunny_stream_service.urlopen")
@patch("app.services.bunny_stream_service.settings")
def test_ping_bunny_stream_ok(mock_settings, mock_urlopen):
    mock_settings.bunny_stream_enabled = True
    mock_settings.BUNNY_STREAM_LIBRARY_ID = "730362"
    mock_settings.BUNNY_STREAM_API_KEY = "test-key"
    mock_urlopen.return_value.__enter__.return_value.read.return_value = b"{}"

    assert bunny.ping_bunny_stream() == "ok"


@patch("app.services.bunny_stream_service.urlopen")
@patch("app.services.bunny_stream_service.settings")
def test_ping_bunny_stream_auth_failed(mock_settings, mock_urlopen):
    mock_settings.bunny_stream_enabled = True
    mock_settings.BUNNY_STREAM_LIBRARY_ID = "730362"
    mock_settings.BUNNY_STREAM_API_KEY = "bad-key"
    mock_urlopen.side_effect = HTTPError(
        url="https://video.bunnycdn.com/library/730362/videos",
        code=401,
        msg="Unauthorized",
        hdrs=None,
        fp=BytesIO(b"{}"),
    )

    assert bunny.ping_bunny_stream() == "auth_failed"
