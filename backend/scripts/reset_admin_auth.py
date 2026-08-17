#!/usr/bin/env python3
"""
Reset a user's email/password in Supabase Auth and sync the app `users` table.

Requires SUPABASE_SERVICE_KEY in backend/.env (admin API access).

Examples:
  # List all auth + app users
  python scripts/reset_admin_auth.py --list

  # Reset admin by current email
  python scripts/reset_admin_auth.py ^
    --email admin@al-qudwah.com ^
    --new-email you@example.com ^
    --new-password "YourNewPassword123" ^
    --promote-admin

  # Reset by Supabase user id
  python scripts/reset_admin_auth.py ^
    --user-id 6cfb7f40-18a5-4308-9eae-944de461be11 ^
    --new-email you@example.com ^
    --new-password "YourNewPassword123" ^
    --promote-admin

  # Fix the admin row in the app DB when you already know the auth user id
  python scripts/reset_admin_auth.py --user-id <uuid> --new-email you@example.com --promote-admin --skip-auth-password
"""
from __future__ import annotations

import argparse
import getpass
import sys
from pathlib import Path
from uuid import UUID

# Allow `python scripts/reset_admin_auth.py` from backend/
BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.core.supabase import get_supabase_admin
from app.db.base import SessionLocal
from app.models.user import User


def _list_users() -> int:
    supabase = get_supabase_admin()
    auth_users = supabase.auth.admin.list_users(per_page=200)

    print("=== Supabase Auth (auth.users) ===")
    for user in auth_users:
        print(f"  {user.id}  {user.email}  created={user.created_at}")

    db = SessionLocal()
    try:
        print("\n=== App profile (public.users) ===")
        rows = db.query(User).order_by(User.created_at.asc()).all()
        if not rows:
            print("  (no rows)")
        for row in rows:
            print(f"  {row.id}  {row.email}  role={row.role}  name={row.full_name or '-'}")
    finally:
        db.close()

    return 0


def _resolve_auth_user_id(supabase, email: str | None, user_id: str | None) -> str:
    if user_id:
        response = supabase.auth.admin.get_user_by_id(user_id)
        if not response or not response.user:
            raise SystemExit(f"No Supabase auth user found for id: {user_id}")
        return str(response.user.id)

    if not email:
        raise SystemExit("Provide --email or --user-id")

    auth_users = supabase.auth.admin.list_users(per_page=200)
    matches = [user for user in auth_users if (user.email or "").lower() == email.lower()]
    if not matches:
        raise SystemExit(f"No Supabase auth user found for email: {email}")
    if len(matches) > 1:
        raise SystemExit(f"Multiple auth users found for email: {email}")
    return str(matches[0].id)


def _prompt_password() -> str:
    password = getpass.getpass("New password: ")
    confirm = getpass.getpass("Confirm password: ")
    if password != confirm:
        raise SystemExit("Passwords do not match")
    if len(password) < 6:
        raise SystemExit("Password must be at least 6 characters")
    return password


def main() -> int:
    parser = argparse.ArgumentParser(description="Reset Supabase Auth user email/password and sync app users table.")
    parser.add_argument("--list", action="store_true", help="List Supabase auth users and app profiles")
    parser.add_argument("--email", help="Current auth email to look up")
    parser.add_argument("--user-id", help="Supabase auth user UUID")
    parser.add_argument("--new-email", help="New login email")
    parser.add_argument("--new-password", help="New password (min 6 chars). Prompts if omitted.")
    parser.add_argument("--full-name", help="Optional full name for public.users")
    parser.add_argument("--promote-admin", action="store_true", help="Set role=admin in public.users")
    parser.add_argument(
        "--skip-auth-password",
        action="store_true",
        help="Only update email/profile in app DB; do not send password to Supabase",
    )
    args = parser.parse_args()

    if args.list:
        return _list_users()

    if not args.new_email and not args.new_password and not args.promote_admin and not args.full_name:
        parser.error("Nothing to update. Provide --new-email, --new-password, --full-name, and/or --promote-admin")

    supabase = get_supabase_admin()
    auth_user_id = _resolve_auth_user_id(supabase, args.email, args.user_id)

    auth_attrs: dict = {}
    if args.new_email:
        auth_attrs["email"] = args.new_email.strip()
        auth_attrs["email_confirm"] = True
    if args.new_password:
        if len(args.new_password) < 6:
            raise SystemExit("Password must be at least 6 characters")
        auth_attrs["password"] = args.new_password
    elif not args.skip_auth_password and (args.new_email or args.promote_admin):
        # Offer to set password when fixing admin login
        try:
            auth_attrs["password"] = _prompt_password()
        except (KeyboardInterrupt, EOFError):
            print("\nCancelled.")
            return 1

    if auth_attrs:
        supabase.auth.admin.update_user_by_id(auth_user_id, auth_attrs)
        print("Updated Supabase Auth user:", auth_user_id)
        if args.new_email:
            print("  email ->", args.new_email)
        if "password" in auth_attrs:
            print("  password -> updated")

    db = SessionLocal()
    try:
        profile = db.query(User).filter(User.id == UUID(auth_user_id)).first()
        if not profile:
            profile = User(
                id=UUID(auth_user_id),
                email=args.new_email or args.email or "",
                role="admin" if args.promote_admin else "student",
                full_name=args.full_name,
            )
            db.add(profile)
            print("Created app profile row for", auth_user_id)
        else:
            if args.new_email:
                profile.email = args.new_email.strip()
            if args.full_name:
                profile.full_name = args.full_name
            if args.promote_admin:
                profile.role = "admin"
            print("Updated app profile row for", auth_user_id)

        db.commit()
        db.refresh(profile)
        print("\nDone.")
        print(f"  id:    {profile.id}")
        print(f"  email: {profile.email}")
        print(f"  role:  {profile.role}")
        print(f"  name:  {profile.full_name or '-'}")
        print("\nSign in at http://localhost:3000/auth/login with the new email and password.")
    finally:
        db.close()

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
