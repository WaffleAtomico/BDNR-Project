import json
import sys
from collections.abc import MutableMapping
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.lib.jsonifiable import to_plain


class DriverMap(MutableMapping):
    """Stand-in for cassandra.util.OrderedMapSerializedKey."""

    def __init__(self, data):
        self._data = dict(data)

    def __getitem__(self, key):
        return self._data[key]

    def __setitem__(self, key, value):
        self._data[key] = value

    def __delitem__(self, key):
        del self._data[key]

    def __iter__(self):
        return iter(self._data)

    def __len__(self):
        return len(self._data)


def test_nested_driver_maps_become_json_serializable():
    value = {"metadata": DriverMap({"campaign": "spring"}), "tags": [DriverMap({"a": 1})]}
    assert json.loads(json.dumps(to_plain(value))) == {
        "metadata": {"campaign": "spring"},
        "tags": [{"a": 1}],
    }
