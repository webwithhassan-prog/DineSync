"""Local owner/developer account recovery. Passwords are stored only as hashes."""
import argparse
from getpass import getpass
from database import Base, engine
import models, security  # noqa: F401  (registers the tables)
from tenancy import get_factory

if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--restaurant", default="main")
    args = parser.parse_args()
    Base.metadata.create_all(engine)
    username = input("Username (lowercase letters, numbers, dots, underscores): ").strip().lower()
    import re
    if not re.fullmatch(r"[a-z0-9][a-z0-9_.-]{2,79}", username): raise SystemExit("Invalid username")
    role = input("Role: ADMIN / WAITER / KITCHEN / DEVELOPER: ").strip().upper()
    if role not in security.ROLES or role == "DEVELOPER" and args.restaurant != "main": raise SystemExit("Invalid role")
    password = getpass("Password (12+ characters): ")
    if password != getpass("Repeat password: "): raise SystemExit("Passwords do not match. Nothing saved.")
    encoded = security.hash_password(password)
    with get_factory(args.restaurant)() as db:
        account = db.get(security.StaffAccount, username)
        if account is None:
            db.add(security.StaffAccount(username=username, name=username, role=role, password_hash=encoded))
        else:
            account.password_hash, account.role, account.active = encoded, role, True
            db.query(security.AccessSession).filter_by(username=username).delete()
        db.add(security.AuditEvent(actor="local-owner", action="ACCOUNT_CONFIGURED", detail=username))
        db.commit()
    print("Account saved. Sign in with your username and password. No restart needed.")
