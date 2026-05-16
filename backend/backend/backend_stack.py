"""
CDK Stack for the Third Places API.

Resources provisioned:
  - Lambda Layer with all pip dependencies (shared by all functions)
  - AWS Secrets Manager reference for the database connection string
  - Lambda Function "core"    (places, localities, categories, waitlist)
  - Lambda Function "spatial" (nearby-amenities, suburb-stats — higher memory)
  - Lambda Function "pedestrian live" (scheduled background data refresh)
  - API Gateway v2 (HTTP API) with path-based routing to each Lambda
  - EventBridge rule for live pedestrian data refresh
  - CloudFormation outputs for the API endpoint URL

Architecture:
  API Gateway ──┬── /api/places/*          → core Lambda   (512 MB, 10 s)
                ├── /api/popular-places     → core Lambda
                ├── /api/localities         → core Lambda
                ├── /api/categories         → core Lambda
                ├── /api/waitlist           → core Lambda
                ├── / & /health            → core Lambda
                ├── /api/nearby-amenities   → spatial Lambda (1024 MB, 30 s)
                └── /api/suburb-stats       → spatial Lambda

  Lambda Layer: third-places-deps-{stage}
    └── python/  (sqlalchemy, psycopg2, pydantic, aws-lambda-powertools, ...)

The stack accepts a ``stage`` context variable (dev | staging | prod).
"""

from aws_cdk import (
    BundlingOptions,
    CfnOutput,
    DockerImage,
    Duration,
    ILocalBundling,
    Stack,
    aws_events as events,
    aws_events_targets as targets,
    aws_iam as iam,
    aws_lambda as lambda_,
    aws_scheduler as scheduler,
    aws_secretsmanager as secretsmanager,
)
from aws_cdk.aws_apigatewayv2 import CorsHttpMethod, CorsPreflightOptions, HttpApi, HttpMethod
from aws_cdk.aws_apigatewayv2_integrations import HttpLambdaIntegration
from constructs import Construct

import jsii
import os
import shutil
import subprocess
import sys


# ---------------------------------------------------------------------------
# Layer bundling — pip install into python/ subdirectory
# ---------------------------------------------------------------------------


@jsii.implements(ILocalBundling)
class _LayerBundling:
    """Bundle pip dependencies into a Lambda Layer structure.

    Lambda Layers require dependencies under python/ so that the runtime
    can find them on sys.path automatically.
    """

    def try_bundle(self, output_dir: str, *, image: DockerImage, **kwargs) -> bool:
        source_dir = os.path.join(os.path.dirname(__file__), "..", "runtime")
        requirements = os.path.join(source_dir, "requirements.txt")

        # Layer structure: output_dir/python/<packages>
        python_dir = os.path.join(output_dir, "python")
        os.makedirs(python_dir, exist_ok=True)

        subprocess.check_call([
            sys.executable, "-m", "pip", "install", "-r", requirements,
            "-t", python_dir, "-q",
            "--platform", "manylinux2014_x86_64",
            "--only-binary", ":all:",
            "--implementation", "cp",
            "--python-version", "3.11",
        ])

        return True


# ---------------------------------------------------------------------------
# Code bundling — only application source (no pip packages)
# ---------------------------------------------------------------------------


@jsii.implements(ILocalBundling)
class _CodeBundling:
    """Bundle application source code only — dependencies are in the Layer."""

    # Files/dirs to exclude from the code bundle.
    _EXCLUDE = {"__pycache__", "requirements.txt", ".env", ".env.example", ".pytest_cache"}

    def try_bundle(self, output_dir: str, *, image: DockerImage, **kwargs) -> bool:
        source_dir = os.path.join(os.path.dirname(__file__), "..", "runtime")
        raw_data_dir = os.path.join(os.path.dirname(__file__), "..", "raw_data")

        for item in os.listdir(source_dir):
            if item in self._EXCLUDE or item.startswith("."):
                continue
            src = os.path.join(source_dir, item)
            dst = os.path.join(output_dir, item)
            if os.path.isdir(src):
                shutil.copytree(src, dst, dirs_exist_ok=True)
            else:
                shutil.copy2(src, dst)

        if os.path.isdir(raw_data_dir):
            shutil.copytree(raw_data_dir, os.path.join(output_dir, "raw_data"), dirs_exist_ok=True)

        return True


# ---------------------------------------------------------------------------
# Stack
# ---------------------------------------------------------------------------


class BackendStack(Stack):
    """Provisions the serverless API infrastructure for Third Places."""

    def __init__(self, scope: Construct, construct_id: str, **kwargs) -> None:
        super().__init__(scope, construct_id, **kwargs)

        stage: str = self.node.try_get_context("stage") or "dev"

        # ------------------------------------------------------------------
        # Lambda Layer — shared pip dependencies
        # ------------------------------------------------------------------
        deps_layer = lambda_.LayerVersion(
            self,
            f"DepsLayer-{stage}",
            layer_version_name=f"third-places-deps-{stage}",
            description="Shared Python dependencies for Third Places API",
            compatible_runtimes=[lambda_.Runtime.PYTHON_3_11],
            code=lambda_.Code.from_asset(
                "runtime",
                bundling=BundlingOptions(
                    image=lambda_.Runtime.PYTHON_3_11.bundling_image,
                    command=[
                        "bash",
                        "-c",
                        "pip install -r requirements.txt -t /asset-output/python -q",
                    ],
                    local=_LayerBundling(),
                ),
            ),
        )

        # ------------------------------------------------------------------
        # Secrets Manager — database connection string
        # ------------------------------------------------------------------
        default_database_secret_name = "third-places/database-url-prod"
        database_secret_name = (
            self.node.try_get_context("databaseSecretName")
            or default_database_secret_name
        )
        db_secret = secretsmanager.Secret.from_secret_name_v2(
            self,
            f"DbSecret-{stage}",
            database_secret_name,
        )
        default_cloudinary_secret_name = "third-places/cloudinary-prod"
        cloudinary_secret_name = (
            self.node.try_get_context("cloudinarySecretName")
            or default_cloudinary_secret_name
        )
        cloudinary_secret = secretsmanager.Secret.from_secret_name_v2(
            self,
            f"CloudinarySecret-{stage}",
            cloudinary_secret_name,
        )
        default_eventfinda_secret_name = "third-places/eventfinda-prod"
        eventfinda_secret_name = (
            self.node.try_get_context("eventfindaSecretName")
            or default_eventfinda_secret_name
        )
        eventfinda_secret = secretsmanager.Secret.from_secret_name_v2(
            self,
            f"EventfindaSecret-{stage}",
            eventfinda_secret_name,
        )

        # Shared environment variables (no plaintext credentials).
        shared_env = {
            "DATABASE_SECRET_ID": database_secret_name,
            "DATABASE_SCHEMA": "third_places",
            "ENV": stage,
        }

        # Application code only (no pip packages — those are in the Layer).
        code_asset = lambda_.Code.from_asset(
            "runtime",
            bundling=BundlingOptions(
                image=lambda_.Runtime.PYTHON_3_11.bundling_image,
                command=[
                    "bash",
                    "-c",
                    "cp -au . /asset-output",
                ],
                local=_CodeBundling(),
            ),
        )

        # ------------------------------------------------------------------
        # Lambda — Core API (places, localities, categories, waitlist)
        # ------------------------------------------------------------------
        core_function = lambda_.Function(
            self,
            f"ThirdPlacesCoreApi-{stage}",
            function_name=f"third-places-core-{stage}",
            runtime=lambda_.Runtime.PYTHON_3_11,
            handler="main_core.handler",
            code=code_asset,
            layers=[deps_layer],
            environment={
                **shared_env,
                "CLOUDINARY_SECRET_ID": cloudinary_secret_name,
                "POWERTOOLS_SERVICE_NAME": f"third-places-core-{stage}",
                "POWERTOOLS_LOG_LEVEL": "INFO" if stage == "prod" else "DEBUG",
            },
            timeout=Duration.seconds(10),
            memory_size=512,
        )
        db_secret.grant_read(core_function)
        cloudinary_secret.grant_read(core_function)

        # ------------------------------------------------------------------
        # Lambda — Spatial API (amenities, suburb-stats)
        # ------------------------------------------------------------------
        spatial_function = lambda_.Function(
            self,
            f"ThirdPlacesSpatialApi-{stage}",
            function_name=f"third-places-spatial-{stage}",
            runtime=lambda_.Runtime.PYTHON_3_11,
            handler="main_spatial.handler",
            code=code_asset,
            layers=[deps_layer],
            environment={
                **shared_env,
                "POWERTOOLS_SERVICE_NAME": f"third-places-spatial-{stage}",
                "POWERTOOLS_LOG_LEVEL": "INFO" if stage == "prod" else "DEBUG",
            },
            timeout=Duration.seconds(30),
            memory_size=1024,
        )
        db_secret.grant_read(spatial_function)

        # ------------------------------------------------------------------
        # Lambda — Pedestrian live data updater (scheduled background job)
        # ------------------------------------------------------------------
        pedestrian_live_function = lambda_.Function(
            self,
            f"ThirdPlacesPedestrianLive-{stage}",
            function_name=f"third-places-pedestrian-live-{stage}",
            runtime=lambda_.Runtime.PYTHON_3_11,
            handler="jobs.pedestrian_live.handler",
            code=code_asset,
            layers=[deps_layer],
            environment={
                **shared_env,
                "POWERTOOLS_SERVICE_NAME": f"third-places-pedestrian-live-{stage}",
                "POWERTOOLS_LOG_LEVEL": "INFO" if stage == "prod" else "DEBUG",
            },
            timeout=Duration.seconds(120),
            memory_size=512,
        )
        db_secret.grant_read(pedestrian_live_function)

        events.Rule(
            self,
            f"PedestrianLiveSchedule-{stage}",
            description="Refresh live pedestrian sensor data every 15 minutes.",
            enabled=True,
            schedule=events.Schedule.rate(Duration.minutes(15)),
            targets=[targets.LambdaFunction(pedestrian_live_function)],
        )

        # ------------------------------------------------------------------
        # Lambda — Public events importer (scheduled Eventfinda refresh)
        # ------------------------------------------------------------------
        public_events_function = lambda_.Function(
            self,
            f"ThirdPlacesPublicEvents-{stage}",
            function_name=f"third-places-public-events-{stage}",
            runtime=lambda_.Runtime.PYTHON_3_11,
            handler="jobs.public_events.handler",
            code=code_asset,
            layers=[deps_layer],
            environment={
                **shared_env,
                "EVENTFINDA_SECRET_ID": eventfinda_secret_name,
                "POWERTOOLS_SERVICE_NAME": f"third-places-public-events-{stage}",
                "POWERTOOLS_LOG_LEVEL": "INFO" if stage == "prod" else "DEBUG",
            },
            timeout=Duration.minutes(15),
            memory_size=512,
        )
        db_secret.grant_read(public_events_function)
        eventfinda_secret.grant_read(public_events_function)

        scheduler_role = iam.Role(
            self,
            f"PublicEventsSchedulerRole-{stage}",
            assumed_by=iam.ServicePrincipal("scheduler.amazonaws.com"),
        )
        public_events_function.grant_invoke(scheduler_role)

        scheduler.CfnSchedule(
            self,
            f"PublicEventsSchedule-{stage}",
            description="Refresh Eventfinda public events twice per day in Melbourne time.",
            flexible_time_window=scheduler.CfnSchedule.FlexibleTimeWindowProperty(
                mode="OFF",
            ),
            schedule_expression="cron(0 2,14 * * ? *)",
            schedule_expression_timezone="Australia/Melbourne",
            state="ENABLED",
            target=scheduler.CfnSchedule.TargetProperty(
                arn=public_events_function.function_arn,
                role_arn=scheduler_role.role_arn,
            ),
        )

        # ------------------------------------------------------------------
        # API Gateway v2 (HTTP API) — path-based routing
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

        core_integration = HttpLambdaIntegration(
            f"CoreProxy-{stage}",
            handler=core_function,
        )
        spatial_integration = HttpLambdaIntegration(
            f"SpatialProxy-{stage}",
            handler=spatial_function,
        )

        # --- Core routes ---------------------------------------------------
        core_paths = [
            ("/api/places", [HttpMethod.GET]),
            ("/api/places/{place_id}", [HttpMethod.GET]),
            ("/api/places/{place_id}/busyness", [HttpMethod.GET]),
            ("/api/places/{place_id}/historical-traffic", [HttpMethod.GET]),
            ("/api/pedestrian-live", [HttpMethod.GET]),
            ("/api/pedestrian-live/{sensor_id}", [HttpMethod.GET]),
            ("/api/places/{place_id}/mood-tags", [HttpMethod.GET, HttpMethod.POST]),
            ("/api/mood-tags", [HttpMethod.GET]),
            ("/api/public-events", [HttpMethod.GET]),
            ("/api/community-events", [HttpMethod.GET, HttpMethod.POST]),
            ("/api/event-location-options", [HttpMethod.GET]),
            ("/api/uploads/cloudinary-signature", [HttpMethod.POST]),
            ("/api/popular-places", [HttpMethod.GET]),
            ("/api/localities", [HttpMethod.GET]),
            ("/api/localities/suggestions", [HttpMethod.GET]),
            ("/api/categories", [HttpMethod.GET]),
            ("/api/waitlist", [HttpMethod.POST]),
        ]
        for path, methods in core_paths:
            http_api.add_routes(
                path=path,
                methods=methods,
                integration=core_integration,
            )

        # Root and health (core Lambda).
        http_api.add_routes(path="/", methods=[HttpMethod.GET], integration=core_integration)
        http_api.add_routes(path="/health", methods=[HttpMethod.GET], integration=core_integration)

        # --- Spatial routes ------------------------------------------------
        spatial_paths = [
            ("/api/nearby-amenities", [HttpMethod.GET]),
            ("/api/suburb-stats", [HttpMethod.GET]),
        ]
        for path, methods in spatial_paths:
            http_api.add_routes(
                path=path,
                methods=methods,
                integration=spatial_integration,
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
        CfnOutput(
            self,
            "CoreFunctionArn",
            value=core_function.function_arn,
            description="Core Lambda function ARN",
        )
        CfnOutput(
            self,
            "SpatialFunctionArn",
            value=spatial_function.function_arn,
            description="Spatial Lambda function ARN",
        )
        CfnOutput(
            self,
            "PedestrianLiveFunctionArn",
            value=pedestrian_live_function.function_arn,
            description="Pedestrian live updater Lambda function ARN",
        )
        CfnOutput(
            self,
            "PublicEventsFunctionArn",
            value=public_events_function.function_arn,
            description="Public events importer Lambda function ARN",
        )
        CfnOutput(
            self,
            "DepsLayerArn",
            value=deps_layer.layer_version_arn,
            description="Shared dependencies Layer ARN",
        )
