import urllib.request
import json

library_id = "730362"
api_key = "62cc6f65-cf56-4c68-8453a063f70e-37b0-4013"

url = f"https://video.bunnycdn.com/library/{library_id}/videos"
payload = {"title": "Test Upload Python"}
body = json.dumps(payload).encode("utf-8")

req = urllib.request.Request(url, method="POST", data=body)
req.add_header("AccessKey", api_key)
req.add_header("Accept", "application/json")
req.add_header("Content-Type", "application/json")

try:
    with urllib.request.urlopen(req, timeout=30) as response:
        print(response.read().decode("utf-8"))
except urllib.error.HTTPError as exc:
    print(f"HTTPError: {exc.code}")
    print(exc.read().decode("utf-8"))

