"""
Third Places API — FastAPI entry point.

This module bootstraps the FastAPI application, registers middleware,
and exposes the AWS Lambda handler via Mangum.
"""

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from mangum import Mangum

app = FastAPI(
    title="Third Places API",
    description="Backend service for the Third Places platform — helping young Melbourne adults discover free community spaces.",
    version="0.1.0",
    docs_url="/docs",
    redoc_url="/redoc",
)

# ---------------------------------------------------------------------------
# Middleware
# ---------------------------------------------------------------------------
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # TODO: restrict to frontend domain in production
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ---------------------------------------------------------------------------
# Health & root
# ---------------------------------------------------------------------------
@app.get("/", tags=["health"])
def root():
    """Root endpoint — confirms the API is reachable."""
    return {"message": "Third Places API is running."}


@app.get("/health", tags=["health"])
def health_check():
    """Lightweight health-check used by load balancers and monitoring."""
    return {"status": "ok"}


# ---------------------------------------------------------------------------
# AWS Lambda handler (via Mangum)
# ---------------------------------------------------------------------------
handler = Mangum(app, lifespan="off")
