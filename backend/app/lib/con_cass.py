import os
import re
from typing import Any, Dict, List, Optional, Sequence

from app.lib.jsonifiable import to_plain
from cassandra import InvalidRequest
from cassandra.cluster import Cluster

_IDENTIFIER_RE = re.compile(r"^[A-Za-z_][A-Za-z0-9_]*$")


def safe_identifier(name: str) -> str:
    """Validate a keyspace/table/column name before it is interpolated in CQL."""
    if not _IDENTIFIER_RE.fullmatch(name or ""):
        raise ValueError(f"Invalid CQL identifier: {name!r}")
    return name


class CassandraConnection:
    def __init__(self):
        host = os.getenv("CASSANDRA_HOST", "cassandra")
        port = int(os.getenv("CASSANDRA_PORT", "9042"))
        self.keyspace = os.getenv("CASSANDRA_KEYSPACE", "pinterest")
        self.cluster = Cluster([host], port=port)
        self.session = self.cluster.connect()
        self._prepared: Dict[str, Any] = {}
        self.set_keyspace()

    # ------------------------------------------------------------------
    # Keyspace / schema helpers
    # ------------------------------------------------------------------

    def set_keyspace(self) -> bool:
        """Select the configured keyspace if it exists."""
        try:
            self.session.set_keyspace(self.keyspace)
            return True
        except InvalidRequest:
            return False

    def create_keyspace(self) -> None:
        self.session.execute(
            f"""
            CREATE KEYSPACE IF NOT EXISTS {safe_identifier(self.keyspace)}
            WITH replication = {{'class': 'SimpleStrategy', 'replication_factor': 1}}
            """
        )
        self.session.set_keyspace(self.keyspace)

    def get_tables(self) -> List[str]:
        rows = self.session.execute(
            "SELECT table_name FROM system_schema.tables WHERE keyspace_name = %s",
            (self.keyspace,),
        )
        return sorted(row.table_name for row in rows)

    # ------------------------------------------------------------------
    # Queries
    # ------------------------------------------------------------------

    def _prepare(self, query: str):
        prepared = self._prepared.get(query)
        if prepared is None:
            prepared = self.session.prepare(query)
            self._prepared[query] = prepared
        return prepared

    def execute_query(
        self,
        query: str,
        params: Optional[Sequence[Any]] = None,
    ) -> List[Dict[str, Any]]:
        """
        Run a CQL statement and return rows as plain dicts.

        Use `?` placeholders in `query` and pass the values in `params`.
        Unparameterized DDL also works.
        """
        if params is None:
            result = self.session.execute(query)
        else:
            result = self.session.execute(self._prepare(query), tuple(params))
        return [
            {key: to_plain(value) for key, value in row._asdict().items()}
            for row in result
        ]

    def insert_row(self, table: str, data: Dict[str, Any]) -> None:
        """Build and run a simple INSERT for one row."""
        table = safe_identifier(table)
        columns = list(data.keys())
        if not columns:
            raise ValueError("No columns provided")

        cols = ", ".join(safe_identifier(column) for column in columns)
        placeholders = ", ".join("?" for _ in columns)
        query = f"INSERT INTO {table} ({cols}) VALUES ({placeholders})"
        self.execute_query(query, [data[column] for column in columns])


# Initialize a singleton instance
cass_conn = CassandraConnection()
