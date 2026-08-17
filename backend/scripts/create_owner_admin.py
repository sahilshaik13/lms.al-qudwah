"""Create/reset the owner admin account requested by the user."""
import sys
from pathlib import Path
from uuid import UUID

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.core.supabase import get_supabase_admin
from app.db.base import SessionLocal
from app.models.user import User

EMAIL = "sk.mohammadsahil786@gmail.com"
PW = "Admin@123456!"


def main():
    sb = get_supabase_admin()
    users = sb.auth.admin.list_users(per_page=200)
    m = next((u for u in users if (u.email or "").lower() == EMAIL.lower()), None)
    if m:
        sb.auth.admin.update_user_by_id(str(m.id), {"password": PW, "email_confirm": True})
        uid = str(m.id)
    else:
        uid = str(sb.auth.admin.create_user({"email": EMAIL, "password": PW, "email_confirm": True}).user.id)

    db = SessionLocal()
    u = db.query(User).filter(User.id == UUID(uid)).first()
    if not u:
        u = User(id=UUID(uid), email=EMAIL, role="admin", full_name="Mohammad Sahil")
        db.add(u)
    else:
        u.role = "admin"
        u.email = EMAIL
    db.commit()
    print("ADMIN READY:", EMAIL, "id=", uid)
    db.close()


if __name__ == "__main__":
    main()
