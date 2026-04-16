#!/usr/bin/env python3
"""
CDK Application entry point.

Usage:
    cdk deploy --context stage=dev      # deploy to dev environment
    cdk deploy --context stage=staging  # deploy to staging
    cdk deploy --context stage=prod     # deploy to production
"""

import os

import aws_cdk as cdk

from backend.backend_stack import BackendStack

app = cdk.App()

stage = app.node.try_get_context("stage") or "dev"

BackendStack(
    app,
    f"ThirdPlaces-{stage}",
    env=cdk.Environment(
        account=os.getenv("CDK_DEFAULT_ACCOUNT"),
        region=os.getenv("CDK_DEFAULT_REGION"),
    ),
)

app.synth()
