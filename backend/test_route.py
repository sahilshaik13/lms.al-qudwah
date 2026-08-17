import asyncio
from app.api.v1.endpoints.courses import create_stream_upload_session
from app.schemas.courses import StreamUploadSessionRequest

class MockUser:
    id = "test"
    role = "admin"
    email = "admin@example.com"

payload = StreamUploadSessionRequest(
    title="Test Direct Function",
    filename="test.mp4",
    max_duration_seconds=3600
)

try:
    response = create_stream_upload_session(payload=payload, current_user=MockUser())
    print("Success:")
    print("Upload URL:", response.upload_url)
    print("Asset ID:", response.asset_id)
except Exception as e:
    print("Failed:", repr(e))
