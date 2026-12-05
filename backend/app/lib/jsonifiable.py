from collections.abc import Mapping


def to_plain(value):
    """Convert driver wrappers (e.g. OrderedMapSerializedKey) to plain JSON-safe containers."""
    if isinstance(value, Mapping):
        return {key: to_plain(item) for key, item in value.items()}
    if isinstance(value, (list, tuple)):
        return [to_plain(item) for item in value]
    return value
