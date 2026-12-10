"""Copy an existing SQLite installation into PostgreSQL (one time).

Run with DineSync stopped, after setup-postgres.ps1 has put the PostgreSQL address in backend\\.env:
    .\\backend\\venv\\Scripts\\python.exe .\\backend\\move_to_postgres.py [--source PATH] [--replace]

- The main restaurant (backend\\dinesync.db) goes to the "public" schema; each restaurants\\restaurant-N.db
  goes to its own schema, restaurant_N.
- The SQLite files are only read, never changed, so switching back is just removing DATABASE_URL from
  backend\\.env.
- Refuses to write over a PostgreSQL database that already has data, unless --replace is given.
- Every table's row count is compared after the copy.
"""
import argparse
import re
import socket
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from database import BASE_DIR, IS_SQLITE, engine, make_engine  # noqa: E402
from dbcopy import copy_all, row_counts  # noqa: E402


def move(source_file, target, replace):
    source = make_engine(f"sqlite:///{Path(source_file).resolve().as_posix()}")
    try:
        before = row_counts(source)
        existing = row_counts(target)
        if sum(existing.values()) and not replace:
            sys.exit(f"PostgreSQL already has data for {source_file.name}. Nothing was changed. Use --replace to overwrite it.")
        copy_all(source, target)
        after = row_counts(target)
    finally:
        source.dispose()
    wrong = {t: (n, after.get(t)) for t, n in before.items() if after.get(t) != n}
    if wrong:
        sys.exit(f"Row counts differ after copying {source_file.name}: {wrong}")
    return before


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--source", default=str(Path(BASE_DIR) / "dinesync.db"), help="the main SQLite database")
    parser.add_argument("--restaurants", default=None, help="folder of restaurant-N.db files (default: next to --source)")
    parser.add_argument("--replace", action="store_true", help="overwrite data already in PostgreSQL")
    args = parser.parse_args()
    if IS_SQLITE:
        sys.exit("DATABASE_URL in backend\\.env does not point to PostgreSQL. Run setup-postgres.ps1 first.")
    if engine.url.host in ("127.0.0.1", "localhost", "::1"):
        with socket.socket() as probe:
            probe.settimeout(0.5)
            if probe.connect_ex(("127.0.0.1", 8000)) == 0:
                sys.exit("DineSync is running. Double-click stop.bat first, then run this again.")
    source = Path(args.source)
    if not source.is_file():
        sys.exit(f"SQLite database not found: {source}")
    folder = Path(args.restaurants) if args.restaurants else source.parent / "restaurants"

    counts = move(source, engine, args.replace)
    print(f"Main restaurant: {sum(counts.values())} rows in {len(counts)} tables copied and checked.")
    import tenancy
    for file in sorted(folder.glob("restaurant-*.db")):
        if not re.fullmatch(r"restaurant-[1-9][0-9]*\.db", file.name):
            continue
        slug = file.stem
        target = tenancy.tenant_engine_for(slug)
        try:
            counts = move(file, target, args.replace)
        finally:
            target.dispose()
        print(f"{slug}: {sum(counts.values())} rows copied and checked (schema {tenancy.schema_name(slug)}).")
    print("Done. DineSync will use PostgreSQL from its next start.")


if __name__ == "__main__":
    main()
