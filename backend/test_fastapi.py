from fastapi.testclient import TestClient
from app.main import app

def test():
    from app.api.deps import get_current_active_user
    from app.models.user import User
    
    # Simple mock user
    class MockUser:
        id = "test"
        role = "admin"
        email = "admin@example.com"
        mfa_totp_enabled = False
        mfa_phone_otp_enabled = False
        login_email_password_enabled = True
        login_email_password_totp_enabled = False
        login_phone_otp_enabled = False
        passkey_enabled = False
        primary_login_method = "email_password"

    app.dependency_overrides[get_current_active_user] = lambda: MockUser()
    
    client = TestClient(app)
    response = client.post(
        "/api/v1/courses/admin/videos/upload-session",
        json={"title": "Test FastAPI Upload", "filename": "test.mp4", "max_duration_seconds": 3600}
    )
    print("Status:", response.status_code)
    print("Response:", response.json())

test()
