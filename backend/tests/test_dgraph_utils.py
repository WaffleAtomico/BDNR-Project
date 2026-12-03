import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.utils.dgraph_utils import (
    DgraphBlock,
    DgraphQuery,
    DgraphUtils,
    DgraphValueVar,
)
from app.utils.dgraph_utils import (
    DgraphIndexFormat as Predicate,
)
from app.utils.dgraph_utils import (
    DgraphIndexType as IndexType,
)
from app.utils.dgraph_utils import (
    DgraphRelationFormat as Relation,
)
from app.utils.dgraph_utils import (
    DgraphTypeFormat as DgraphType,
)


def test_schema_matches_expected_format():
    schema = DgraphUtils().create_full_schema(
        [DgraphType("User", ["user_id", "FOLLOWS"]), DgraphType("Tag", ["name"])],
        [
            Predicate("user_id", "string", IndexType.INDEX_EXACT),
            Predicate("name", "string", [IndexType.INDEX_FULLTEXT, IndexType.INDEX_EXACT]),
            Predicate("FOLLOWS", "[uid]", reverse=True),
        ],
    )
    assert schema == (
        "user_id: string @index(exact) .\n"
        "name: string @index(fulltext, exact) .\n"
        "FOLLOWS: [uid] @reverse .\n"
        "\n"
        "type User {\n"
        "    user_id\n"
        "    FOLLOWS\n"
        "}\n"
        "\n"
        "type Tag {\n"
        "    name\n"
        "}\n"
    )


def test_query_and_nested_relation():
    assert DgraphUtils().create_dgraph_query("q", 'eq(name, "test")', ["uid", "name"]) == (
        '{ q(func: eq(name, "test")) { uid name } }'
    )
    relation = Relation(
        "~BELONGS",
        ["pin_id"],
        directive="(orderdesc: rating, first: 5)",
        filter="NOT uid(x)",
    )
    assert str(relation) == "~BELONGS (orderdesc: rating, first: 5) @filter(NOT uid(x)) { pin_id }"


def test_full_query_with_variables_and_var_blocks():
    query = DgraphQuery(
        name="related",
        variables=["$tag_id: string"],
        blocks=[
            DgraphBlock("var", "eq(tag_id, $tag_id)", attributes=[
                DgraphValueVar("users", "~LIKES"),
            ]),
            DgraphBlock("related", "uid(users)",
                        pagination="orderdesc: val(shared), first: 10",
                        attributes=[
                            "tag_id",
                            Relation("val(shared)", alias="occurrence_count"),
                        ]),
        ],
    )
    assert str(query) == (
        "query related($tag_id: string) { "
        "var(func: eq(tag_id, $tag_id)) { users as ~LIKES } "
        "related(func: uid(users), orderdesc: val(shared), first: 10) { "
        "tag_id occurrence_count: val(shared) } }"
    )


def test_block_directive_and_filter():
    query = DgraphQuery(blocks=[
        DgraphBlock("pin", "eq(pin_id, $pin_id)",
                    directives=["@recurse(depth: 10, loop: false)"],
                    attributes=["pin_id", "RELATED"]),
        DgraphBlock("contacts", "uid(friends)", attributes=["user_id"], relations=[
            Relation("LIKES", values=["name"], filter="uid(board_tags)"),
        ]),
    ])
    assert str(query) == (
        "{ pin(func: eq(pin_id, $pin_id)) @recurse(depth: 10, loop: false) "
        "{ pin_id RELATED } "
        "contacts(func: uid(friends)) { user_id LIKES @filter(uid(board_tags)) { name } } }"
    )


if __name__ == "__main__":
    test_schema_matches_expected_format()
    test_query_and_nested_relation()
    test_full_query_with_variables_and_var_blocks()
    test_block_directive_and_filter()
    print("OK")
