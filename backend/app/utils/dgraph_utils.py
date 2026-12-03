"""
Formateador de schema y consultas de Dgraph.

La idea es no escribir DQL a mano: se declaran predicados, tipos y bloques de
consulta como objetos y ellos saben cómo imprimirse.
"""
from __future__ import annotations

from enum import Enum


class DgraphIndexType(Enum):
    # String index types
    INDEX_TERM = "term"
    INDEX_EXACT = "exact"
    INDEX_FULLTEXT = "fulltext"
    INDEX_HASH = "hash"
    INDEX_TRIGRAM = "trigram"
    INDEX_NGRAM = "ngram"

    # Vector index type
    INDEX_HNSW = "hnsw"

    # Date index types
    INDEX_YEAR = "year"
    INDEX_MONTH = "month"
    INDEX_DAY = "day"
    INDEX_HOUR = "hour"

    # Scalar index types
    INDEX_INT = "int"
    INDEX_FLOAT = "float"
    INDEX_BOOL = "bool"
    INDEX_GEO = "geo"


class DgraphIndexFormat:
    """Un predicado del schema: `nombre: tipo @index(...) @reverse .`"""

    def __init__(
        self,
        value: str,
        type_str: str = "string",
        indexType: DgraphIndexType | list[DgraphIndexType] | None = None,
        reverse: bool = False,
    ):
        self.value = value
        self.type_str = type_str
        self.indexType = indexType
        self.reverse = reverse

    def __str__(self):
        indexes = self.indexType
        if indexes is None:
            indexes = []
        elif isinstance(indexes, DgraphIndexType):
            indexes = [indexes]
        index_str = (
            f" @index({', '.join(index.value for index in indexes)})" if indexes else ""
        )
        reverse_str = " @reverse" if self.reverse else ""
        return f"{self.value}: {self.type_str}{index_str}{reverse_str} ."


class DgraphTypeFormat:
    """Un bloque `type Nombre { ... }` con sus predicados."""

    def __init__(self, type_name: str, value: list[str]):
        self.type_name = type_name
        self.value = value

    def __str__(self):
        fields = "\n".join(f"    {value}" for value in self.value)
        return f"type {self.type_name} {{\n{fields}\n}}"


class DgraphRelationFormat:
    """Una selección dentro de una consulta, con hijos anidados opcionales.

    name       nombre del predicado o expresión (`title`, `~BELONGS`, `val(shared)`).
    values     atributos simples u otras selecciones que van dentro de las llaves.
    relations  selecciones anidadas (misma estructura).
    directive  texto entre paréntesis, p. ej. `(orderdesc: rating, first: 10)`.
    filter     condición de @filter, sin el `@filter(...)`.
    alias      nombre alterno antes de los dos puntos (`count: count(uid)`).
    """

    def __init__(
        self,
        name: str,
        values: list[str] | None = None,
        relations: list[DgraphRelationFormat] | None = None,
        directive: str | None = None,
        filter: str | None = None,
        alias: str | None = None,
    ):
        self.name = name
        self.values = values or []
        self.relations = relations
        self.directive = directive
        self.filter = filter
        self.alias = alias
        if relations is not None:
            if not isinstance(relations, list):
                raise TypeError(
                    f"Wrong argument type for relations. Expected list, but got {type(relations).__name__}."
                )
            for rel in relations:
                if not isinstance(rel, DgraphRelationFormat):
                    raise TypeError("All items inside 'relations' must be instances of DgraphRelationFormat.")

    def __str__(self):
        header = f"{self.alias}: {self.name}" if self.alias else self.name
        if self.directive:
            header += f" {self.directive}"
        if self.filter:
            header += f" @filter({self.filter})"
        children = [str(value) for value in self.values]
        children += [str(relation) for relation in (self.relations or [])]
        if children:
            return f"{header} {{ {' '.join(children)} }}"
        return header


class DgraphValueVar:
    """Una variable de valor: `nombre as predicado @filter(...)`."""

    def __init__(self, name: str, predicate: str, filter: str | None = None):
        self.name = name
        self.predicate = predicate
        self.filter = filter

    def __str__(self):
        header = f"{self.name} as {self.predicate}"
        if self.filter:
            header += f" @filter({self.filter})"
        return header


class DgraphBlock:
    """Un bloque raíz de la consulta (`tags(func: ...) { ... }`).

    queryfunc  función del bloque, p. ej. `eq(user_id, $user_id)` o `type(User)`.
    pagination opciones que van dentro de `func:`, p. ej. `orderdesc: val(shared), first: 10`.
    directives texto después del bloque, p. ej. `@recurse(...)` o `@filter(...)`.
    """

    def __init__(
        self,
        name: str,
        queryfunc: str | None = None,
        attributes: list | None = None,
        directives: list[str] | None = None,
        relations: list[DgraphRelationFormat] | None = None,
        pagination: str | None = None,
    ):
        self.name = name
        self.queryfunc = queryfunc
        self.attributes = attributes or []
        self.directives = directives or []
        self.relations = relations or []
        self.pagination = pagination

    def __str__(self):
        if self.queryfunc is None:
            header = self.name
        else:
            func = self.queryfunc
            if self.pagination:
                func += f", {self.pagination}"
            header = f"{self.name}(func: {func})"
        if self.directives:
            header += f" {' '.join(self.directives)}"
        children = [str(attribute) for attribute in self.attributes]
        children += [str(relation) for relation in self.relations]
        return f"{header} {{ {' '.join(children)} }}"


class DgraphQuery:
    """Consulta completa: `query nombre($var: tipo) { bloques }`."""

    def __init__(
        self,
        blocks: list[DgraphBlock],
        name: str | None = None,
        variables: list[str] | None = None,
    ):
        self.blocks = blocks or []
        self.name = name
        self.variables = variables or []

    def __str__(self):
        header = ""
        if self.name:
            declarations = f"({', '.join(self.variables)})" if self.variables else ""
            header = f"query {self.name}{declarations} "
        body = " ".join(str(block) for block in self.blocks)
        return f"{header}{{ {body} }}"


class DgraphUtils:
    def create_dgraph_query(
        self,
        query_name: str,
        queryfunc: str,
        attributes: list[str] | None = None,
        directives: list[str] | None = None,
        relations: list[DgraphRelationFormat] | None = None,
        pagination: str | None = None,
    ) -> str:
        """Arma `{ nombre(func: ...) [directivas] { atributos relaciones } }`."""
        block = DgraphBlock(
            query_name,
            queryfunc,
            attributes=attributes,
            directives=directives,
            relations=relations,
            pagination=pagination,
        )
        return f"{{ {block} }}"

    def query(self, *args, **kwargs) -> str:
        """Alias de `create_dgraph_query` (mismo nombre que en la referencia)."""
        return self.create_dgraph_query(*args, **kwargs)

    def create_query(
        self,
        blocks: list[DgraphBlock],
        name: str | None = None,
        variables: list[str] | None = None,
    ) -> str:
        return str(DgraphQuery(blocks, name=name, variables=variables))

    def create_schema(
        self,
        schema_type_name: str,
        values: list[str],
        indexes: list[DgraphIndexFormat] | None = None,
        values_type: list[DgraphIndexFormat] | None = None,
    ) -> str:
        """Arma un bloque de tipo seguido de sus predicados."""
        blocks = [str(DgraphTypeFormat(schema_type_name, values or []))]
        blocks += [str(index) for index in (indexes or [])]
        blocks += [str(value_type) for value_type in (values_type or [])]
        return "\n".join(blocks)

    def create_full_schema(
        self,
        types: list[DgraphTypeFormat],
        predicates: list[DgraphIndexFormat],
    ) -> str:
        """Arma el schema completo: primero los predicados y después los tipos."""
        predicate_lines = "\n".join(str(predicate) for predicate in predicates)
        type_blocks = "\n\n".join(str(dgraph_type) for dgraph_type in types)
        return f"{predicate_lines}\n\n{type_blocks}\n"
