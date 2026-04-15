#!/usr/bin/env python3
"""
Local development server for the Third Places API.

Constructs a synthetic API Gateway v2 event from each HTTP request
and feeds it into the same Powertools handler that runs on Lambda.

Usage:
    python local_dev.py              # http://0.0.0.0:8000
    python local_dev.py --port 3000  # http://0.0.0.0:3000
"""

from __future__ import annotations

import argparse
import json
import os
import sys
from urllib.parse import parse_qs, unquote

# Ensure the runtime package is on the Python path so that
# absolute imports (e.g. `from config import ...`) resolve correctly.
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "runtime"))

# Set Powertools env defaults for local development.
os.environ.setdefault("POWERTOOLS_SERVICE_NAME", "third-places-local")
os.environ.setdefault("POWERTOOLS_LOG_LEVEL", "DEBUG")
os.environ.setdefault("POWERTOOLS_DEV", "true")

from main import handler  # noqa: E402


def _build_apigw_v2_event(scope: dict, body: bytes) -> dict:
    """Build a minimal API Gateway v2 (HTTP API) event from an ASGI scope."""
    path = unquote(scope.get("path", "/"))
    method = scope.get("method", "GET")
    headers_raw = scope.get("headers", [])
    headers = {k.decode(): v.decode() for k, v in headers_raw}
    qs = parse_qs(scope.get("query_string", b"").decode(), keep_blank_values=True)
    query_params = {k: v[0] if len(v) == 1 else v for k, v in qs.items()}

    return {
        "version": "2.0",
        "routeKey": f"{method} {path}",
        "rawPath": path,
        "rawQueryString": scope.get("query_string", b"").decode(),
        "headers": headers,
        "queryStringParameters": query_params or None,
        "body": body.decode() if body else None,
        "isBase64Encoded": False,
        "requestContext": {
            "http": {
                "method": method,
                "path": path,
                "protocol": "HTTP/1.1",
                "sourceIp": "127.0.0.1",
            },
            "stage": "$default",
            "requestId": "local-dev",
        },
    }


class _LambdaContext:
    """Minimal stub for LambdaContext used by Powertools decorators."""

    function_name = "local-dev"
    memory_limit_in_mb = 512
    invoked_function_arn = "arn:aws:lambda:local:000000000000:function:local-dev"
    aws_request_id = "local-dev-request-id"

    @staticmethod
    def get_remaining_time_in_millis() -> int:
        return 300_000


async def app(scope: dict, receive, send) -> None:
    """ASGI application that proxies requests through the Lambda handler."""
    if scope["type"] == "lifespan":
        while True:
            msg = await receive()
            if msg["type"] == "lifespan.startup":
                await send({"type": "lifespan.startup.complete"})
            elif msg["type"] == "lifespan.shutdown":
                await send({"type": "lifespan.shutdown.complete"})
                return
        return

    if scope["type"] != "http":
        return

    # Read request body
    body = b""
    while True:
        msg = await receive()
        body += msg.get("body", b"")
        if not msg.get("more_body", False):
            break

    event = _build_apigw_v2_event(scope, body)
    result = handler(event, _LambdaContext())

    status_code = result.get("statusCode", 200)
    resp_headers = result.get("headers", {})
    resp_body = result.get("body", "")

    raw_headers = [(k.encode(), str(v).encode()) for k, v in resp_headers.items()]
    raw_headers.append((b"content-type", b"application/json"))

    await send({
        "type": "http.response.start",
        "status": status_code,
        "headers": raw_headers,
    })
    await send({
        "type": "http.response.body",
        "body": resp_body.encode() if isinstance(resp_body, str) else resp_body,
    })


def main() -> None:
    parser = argparse.ArgumentParser(description="Third Places API — local dev server")
    parser.add_argument("--host", default="0.0.0.0", help="Bind address")
    parser.add_argument("--port", type=int, default=8000, help="Port number")
    args = parser.parse_args()

    import uvicorn

    print(f"\n  Third Places API running at http://{args.host}:{args.port}\n")
    uvicorn.run(app, host=args.host, port=args.port)


if __name__ == "__main__":
    main()
