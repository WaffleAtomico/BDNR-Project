"""
Operaciones de escritura sobre Dgraph (schema, nodos, relaciones, limpieza) y ayuda para consultas.

Las usa el router de Dgraph. Los nodos se crean primero y Dgraph responde con el uid que le dio
a cada uno; con esos uid se crean después las relaciones.
"""
import json

import pydgraph

from app.lib.con_dgh import dgh_conn
from app.models.dgraph_models import DGRAPH_SCHEMA, Edges, Nodes

# grupo de Nodes -> tipo de nodo en Dgraph
NODE_TYPES = {"users": "User", "tags": "Tag", "pins": "Pin", "boards": "Board"}
# grupo de Nodes -> campo que identifica al nodo
NODE_ID_FIELDS = {"users": "user_id", "tags": "tag_id", "pins": "pin_id", "boards": "board_id"}


def apply_schema():
    dgh_conn.client.alter(pydgraph.Operation(schema=DGRAPH_SCHEMA))


def clear_data():
    """Borra todos los nodos y relaciones. Conserva el schema."""
    dgh_conn.client.alter(pydgraph.Operation(drop_op=pydgraph.Operation.DATA))


def create_nodes(nodes: Nodes) -> dict:
    """Crea los nodos y devuelve {grupo: {id del nodo: uid en Dgraph}}."""
    objects = []
    labels = {}  # etiqueta temporal -> (grupo, id del nodo)

    for group, dgraph_type in NODE_TYPES.items():
        id_field = NODE_ID_FIELDS[group]
        for i, node in enumerate(getattr(nodes, group)):
            label = f"{group}{i}"
            obj = node.model_dump()
            obj["uid"] = f"_:{label}"
            obj["dgraph.type"] = dgraph_type
            objects.append(obj)
            labels[label] = (group, obj[id_field])

    uids = {group: {} for group in NODE_TYPES}
    if not objects:
        return uids

    response = dgh_conn.execute_mutation(
        pydgraph.Mutation(set_json=json.dumps(objects).encode("utf-8"))
    )
    for label, (group, node_id) in labels.items():
        uids[group][node_id] = response.uids[label]
    return uids


def create_edges(edges: Edges) -> int:
    """Crea las relaciones entre nodos que ya existen. Devuelve cuántas se crearon."""
    by_source = {}
    for edge in edges.edges:
        source = by_source.setdefault(edge.from_uid, {"uid": edge.from_uid})
        source.setdefault(edge.type, []).append({"uid": edge.to_uid})

    if by_source:
        dgh_conn.execute_mutation(
            pydgraph.Mutation(set_json=json.dumps(list(by_source.values())).encode("utf-8"))
        )
    return len(edges.edges)


def run_query(query: str, variables: dict | None = None) -> dict:
    """Ejecuta una consulta DQL de solo lectura. Las variables viajan aparte (no se pegan al texto)."""
    txn = dgh_conn.client.txn(read_only=True)
    try:
        response = txn.query(query, variables=variables)
        return json.loads(response.json)
    finally:
        txn.discard()