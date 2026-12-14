"""Execute raw SQL with safety checks — admin/CEO only.

A pasted script runs as one unit. Either every statement is kept or none is,
and a failure never leaves the connection inside a broken transaction.
"""

import sqlparse
from django.db import connection as django_connection
from django.db import transaction

from .connection import resolve_source

# Statements that are ALLOWED (read + DML)
ALLOWED_STATEMENTS = {"SELECT", "INSERT", "UPDATE", "DELETE", "WITH", "EXPLAIN"}

# Transaction control in a pasted script. The console opens, commits and rolls
# back the transaction itself, so these keywords are accepted and then skipped:
# a BEGIN from the script would fight the console's own transaction.
TRANSACTION_KEYWORDS = {"BEGIN", "COMMIT", "ROLLBACK", "END", "START", "SAVEPOINT", "RELEASE"}

# Statements that are BLOCKED (DDL / dangerous)
BLOCKED_STATEMENTS = {"DROP", "ALTER", "CREATE", "TRUNCATE", "GRANT", "REVOKE", "REINDEX", "COMMENT"}

QUERY_TIMEOUT_SECONDS = 30


def execute_sql(source_str, sql, allow_multi=False):
    """
    Execute a SQL query with safety guardrails.

    Args:
        source_str: "local" or "external_<id>".
        sql: The SQL string.
        allow_multi: If True, allow multiple statements (admin override).

    Returns:
        For SELECT: {columns, data, row_count}
        For DML: {rows_affected}
        For blocked: raises ValueError

    Every statement of one call runs in a single transaction, so a failure
    half way through a script leaves the database unchanged.
    """
    sql = sql.strip().rstrip(";").strip()
    if not sql:
        raise ValueError("Empty SQL query")

    # Parse with sqlparse to extract individual statements. A script carries
    # comment lines and a trailing comment block; those are not statements.
    parsed = sqlparse.parse(sql)
    statements = [str(s).strip() for s in parsed if str(s).strip()]
    statements = [s for s in statements if not _is_only_comments(s)]

    if not statements:
        raise ValueError("The script has no statement to run.")

    if len(statements) > 1 and not allow_multi:
        raise ValueError(
            "Multiple statements not allowed. Enable multi-statement mode or execute one query at a time."
        )

    # Safety check on each statement
    for stmt in statements:
        first_word = _get_first_keyword(stmt).upper()
        if first_word in BLOCKED_STATEMENTS:
            raise ValueError(f"Statement '{first_word}' is not allowed for security reasons.")
        if first_word not in ALLOWED_STATEMENTS and first_word not in TRANSACTION_KEYWORDS:
            raise ValueError(f"Statement '{first_word}' is not allowed.")

    src_type, src_id = resolve_source(source_str)

    if src_type == "local":
        # atomic() commits when the block ends and rolls back on any error, so
        # the connection never stays in an aborted transaction.
        with transaction.atomic():
            with django_connection.cursor() as cursor:
                return _run_all(cursor, statements)

    conn, close = _get_conn(src_type, src_id)
    previous_autocommit = conn.autocommit
    try:
        conn.autocommit = False
        try:
            with conn.cursor() as cursor:
                result = _run_all(cursor, statements)
            conn.commit()
            return result
        except Exception:
            conn.rollback()
            raise
        finally:
            conn.autocommit = previous_autocommit
    finally:
        if close:
            conn.close()


def _run_all(cursor, statements):
    """Run the statements in order and collect one result for the whole script."""
    last_result = None
    affected = 0
    skipped = 0

    for stmt in statements:
        first_word = _get_first_keyword(stmt).upper()

        if first_word in TRANSACTION_KEYWORDS:
            # The console owns the transaction; see execute_sql.
            skipped += 1
            continue

        cursor.execute(stmt)

        if first_word in ("SELECT", "WITH", "EXPLAIN"):
            columns = [desc[0] for desc in cursor.description] if cursor.description else []
            rows = [dict(zip(columns, row)) for row in cursor.fetchall()]
            last_result = {"columns": columns, "data": rows, "row_count": len(rows)}
        else:
            affected += max(cursor.rowcount, 0)

    if last_result is not None:
        last_result["statements"] = len(statements)
        last_result["skipped"] = skipped
        return last_result
    return {"rows_affected": affected, "statements": len(statements), "skipped": skipped}


def _is_only_comments(statement):
    """True for a block of comment lines, which sqlparse splits off as a chunk."""
    return not sqlparse.format(statement, strip_comments=True).strip()


def _get_first_keyword(sql):
    """Extract the first keyword from a SQL statement."""
    tokens = sqlparse.parse(sql)[0].tokens
    for token in tokens:
        if token.ttype in (sqlparse.tokens.Keyword, sqlparse.tokens.Keyword.DDL, sqlparse.tokens.Keyword.DML):
            return str(token).strip()
    # Fallback: first word
    return sql.split()[0] if sql.split() else ""


def _get_conn(src_type, src_id):
    from apps.db_manager.models import ExternalDatabase
    import psycopg2

    ext_db = ExternalDatabase.objects.get(pk=src_id, is_active=True)
    return psycopg2.connect(**ext_db.get_connection_params()), True
