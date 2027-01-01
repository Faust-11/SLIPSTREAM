#!/usr/bin/env python3
"""Відбиток даних схеми f1: однаковий, доки не змінилось жодне значення, з якого збирається сайт (data-sync.yml).

    DATABASE_URL=… python3 scripts/db/data_fingerprint.py     # друкує 32 символи (md5)

Враховує всі таблиці й матеріалізовані подання f1, крім службових журналів, і не враховує часових позначок запису
(loaded_at, updated_at, …): повторна синхронізація тих самих даних дає той самий відбиток. Порядок рядків не важливий.
"""
from __future__ import annotations

import hashlib
import os
import sys

import psycopg
from psycopg import sql

# Журнали завантажень і міграцій: змінюються без зміни даних сайту.
SKIP_TABLES = {"data_loads", "schema_migrations"}
VOLATILE = ["loaded_at", "uploaded_at", "updated_at", "created_at", "checked_at"]

RELATIONS = """
    select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'f1' and c.relkind in ('r', 'm') order by c.relname
"""


def fingerprint(conn: psycopg.Connection) -> str:
    names = [r[0] for r in conn.execute(RELATIONS) if r[0] not in SKIP_TABLES]
    if not names:
        sys.exit("У схемі f1 немає таблиць")
    digest = hashlib.md5(usedforsecurity=False)
    for name in names:
        count, total = conn.execute(
            sql.SQL("select count(*), coalesce(sum(hashtextextended((to_jsonb(t) - %s::text[])::text, 0)::numeric), 0) from f1.{} t")
            .format(sql.Identifier(name)),
            (VOLATILE,),
        ).fetchone()
        digest.update(f"{name}:{count}:{total}\n".encode())
    return digest.hexdigest()


if __name__ == "__main__":
    dsn = os.environ.get("DATABASE_URL") or sys.exit("DATABASE_URL не задано")
    with psycopg.connect(dsn) as connection:
        print(fingerprint(connection))
