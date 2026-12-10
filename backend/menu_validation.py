"""Bound menu input without adding an image-processing runtime dependency."""
import base64
import binascii
from urllib.parse import urlsplit


def photo(value):
    if value is None or not value:
        return value
    if value.startswith("data:"):
        if len(value) > 2_000_000:
            raise ValueError("Photo is too large. Choose a smaller image.")
        header, separator, encoded = value.partition(",")
        if not separator or header not in {"data:image/jpeg;base64", "data:image/png;base64", "data:image/webp;base64"}:
            raise ValueError("Use a JPEG, PNG or WebP photo")
        try:
            data = base64.b64decode(encoded, validate=True)
        except (ValueError, binascii.Error):
            raise ValueError("Photo data could not be read") from None
        signatures = {"data:image/jpeg;base64": data.startswith(b"\xff\xd8\xff"),
                      "data:image/png;base64": data.startswith(b"\x89PNG\r\n\x1a\n"),
                      "data:image/webp;base64": data.startswith(b"RIFF") and data[8:12] == b"WEBP"}
        if not signatures[header]:
            raise ValueError("Photo type does not match its content")
        return value
    url = urlsplit(value)
    if len(value) > 2048 or url.scheme not in {"http", "https"} or not url.hostname or url.username or url.password:
        raise ValueError("Use a complete HTTPS image URL or upload a photo")
    return value
