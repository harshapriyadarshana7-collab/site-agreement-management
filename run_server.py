"""Production-style server for Windows (office PC / VM): py run_server.py  -> http://<this-pc>:8000"""
import os

from waitress import serve

from app import app

if __name__ == "__main__":
    port = int(os.environ.get("PORT", 8000))
    print(f"Site Agreement Management running on http://0.0.0.0:{port}")
    serve(app, host="0.0.0.0", port=port, threads=8)
