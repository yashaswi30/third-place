"""
CDK Stack for the Third Places API.

Resources provisioned:
  - AWS Lambda Function (Python 3.11) bundled from the runtime/ directory
  - API Gateway v2 (HTTP API) with CORS and Lambda proxy integration
  - CloudFormation outputs for the API endpoint URL

The stack accepts a `stage` context variable (dev | staging | prod) to support
multi-environment deployment aligned with the project's branching strategy:
  - dev branch     → cdk deploy --context stage=dev
  - staging branch → cdk deploy --context stage=staging
  - main branch    → cdk deploy --context stage=prod
"""

from aws_cdk import (
    BundlingOptions,
    CfnOutput,
    DockerImage,
    Duration,
    ILocalBundling,
    Stack,
    aws_lambda as lambda_,
)
from aws_cdk.aws_apigatewayv2 import CorsHttpMethod, CorsPreflightOptions, HttpApi, HttpMethod
from aws_cdk.aws_apigatewayv2_integrations import HttpLambdaIntegration
from constructs import Construct

import jsii
import os
import shutil
import subprocess


@jsii.implements(ILocalBundling)
class _LocalBundling:
    """Bundle Lambda code locally with pip — no Docker required."""

    def try_bundle(self, output_dir: str, *, image: DockerImage, **kwargs) -> bool:
        source_dir = os.path.join(os.path.dirname(__file__), "..", "runtime")
        requirements = os.path.join(source_dir, "requirements.txt")

        # Install dependencies targeting Lambda's platform (Amazon Linux x86_64)
        # This ensures psycopg2-binary gets the manylinux wheel, not macOS ARM.
        subprocess.check_call([
            "pip", "install", "-r", requirements,
            "-t", output_dir, "-q",
            "--platform", "manylinux2014_x86_64",
            "--only-binary", ":all:",
            "--implementation", "cp",
            "--python-version", "3.11",
        ])

        # Copy source code
        for item in os.listdir(source_dir):
            src = os.path.join(source_dir, item)
            dst = os.path.join(output_dir, item)
            if os.path.isdir(src):
                shutil.copytree(src, dst, dirs_exist_ok=True)
            else:
                shutil.copy2(src, dst)

        return True

class BackendStack(Stack):
    """Provisions the serverless API infrastructure for Third Places."""

    def __init__(self, scope: Construct, construct_id: str, **kwargs) -> None:
        super().__init__(scope, construct_id, **kwargs)

        stage: str = self.node.try_get_context("stage") or "dev"

        # ------------------------------------------------------------------
        # Lambda Function
        # ------------------------------------------------------------------
        # The runtime/ directory is bundled with its pip dependencies during
        # `cdk synth`. The bundling step runs inside a Docker container that
        # matches the Lambda Python 3.11 runtime.
        #
        # Bundling: tries local pip install first (no Docker needed).
        # Falls back to Docker if local bundling fails.
        api_function = lambda_.Function(
            self,
            f"ThirdPlacesApi-{stage}",
            function_name=f"third-places-api-{stage}",
            runtime=lambda_.Runtime.PYTHON_3_11,
            handler="main.handler",
            code=lambda_.Code.from_asset(
                "runtime",
                bundling=BundlingOptions(
                    image=lambda_.Runtime.PYTHON_3_11.bundling_image,
                    command=[
                        "bash",
                        "-c",
                        "pip install -r requirements.txt -t /asset-output "
                        "&& cp -au . /asset-output",
                    ],
                    local=_LocalBundling(),
                ),
            ),
            environment={
                "POWERTOOLS_SERVICE_NAME": f"third-places-{stage}",
                "POWERTOOLS_LOG_LEVEL": "INFO" if stage == "prod" else "DEBUG",
                "DATABASE_SCHEMA": "third_places",
                "DATABASE_URL": (
                    "postgresql+psycopg2://postgres:pass5120helix"
                    "@db-master-instance-5120.cnck62mcif5j"
                    ".ap-southeast-4.rds.amazonaws.com:5432/postgres"
                ),
                "ENV": stage,
            },
            timeout=Duration.seconds(30),
            memory_size=512,
        )

        # ------------------------------------------------------------------
        # API Gateway v2 (HTTP API)
        # ------------------------------------------------------------------
        http_api = HttpApi(
            self,
            f"ThirdPlacesHttpApi-{stage}",
            api_name=f"third-places-{stage}",
            cors_preflight=CorsPreflightOptions(
                allow_origins=["*"],
                allow_methods=[CorsHttpMethod.ANY],
                allow_headers=["Content-Type", "Authorization"],
                max_age=Duration.hours(1),
            ),
        )

        integration = HttpLambdaIntegration(
            f"LambdaProxy-{stage}",
            handler=api_function,
        )

        http_api.add_routes(
            path="/{proxy+}",
            methods=[HttpMethod.ANY],
            integration=integration,
        )

        # Root path needs its own route (API Gateway doesn't match / with /{proxy+}).
        http_api.add_routes(
            path="/",
            methods=[HttpMethod.GET],
            integration=integration,
        )

        # ------------------------------------------------------------------
        # Outputs
        # ------------------------------------------------------------------
        CfnOutput(
            self,
            "ApiUrl",
            value=http_api.url or "",
            description="Third Places API endpoint URL",
        )
