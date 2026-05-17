"""
CDK Stack assertions — verify the synthesized CloudFormation template
contains the expected Lambda function and API Gateway resources.
"""

from __future__ import annotations

from functools import lru_cache
import aws_cdk as cdk
import aws_cdk.assertions as assertions

from backend.backend_stack import BackendStack, _CodeBundling


@lru_cache(maxsize=None)
def _synth_template(
    stage: str = "test",
    database_secret_name: str | None = None,
) -> assertions.Template:
    """Synthesize the BackendStack and return the assertion template."""
    context = {"stage": stage}
    if database_secret_name:
        context["databaseSecretName"] = database_secret_name
    app = cdk.App(context=context)
    stack = BackendStack(app, f"TestStack-{stage}")
    return assertions.Template.from_stack(stack)


class TestBackendStack:
    def test_lambda_function_created(self):
        template = _synth_template()
        template.resource_count_is("AWS::Lambda::Function", 4)

    def test_lambda_runtime_is_python311(self):
        template = _synth_template()
        template.has_resource_properties(
            "AWS::Lambda::Function",
            {
                "Runtime": "python3.11",
                "Handler": "main_core.handler",
            },
        )
        template.has_resource_properties(
            "AWS::Lambda::Function",
            {
                "Runtime": "python3.11",
                "Handler": "main_spatial.handler",
            },
        )
        template.has_resource_properties(
            "AWS::Lambda::Function",
            {
                "Runtime": "python3.11",
                "Handler": "jobs.pedestrian_live.handler",
            },
        )
        template.has_resource_properties(
            "AWS::Lambda::Function",
            {
                "Runtime": "python3.11",
                "Handler": "jobs.public_events.handler",
            },
        )

    def test_lambda_timeout(self):
        template = _synth_template()
        template.has_resource_properties(
            "AWS::Lambda::Function",
            {
                "Timeout": 30,
            },
        )

    def test_lambda_memory(self):
        template = _synth_template()
        template.has_resource_properties(
            "AWS::Lambda::Function",
            {
                "MemorySize": 512,
            },
        )

    def test_lambda_environment_variables(self):
        template = _synth_template(stage="dev")
        template.has_resource_properties(
            "AWS::Lambda::Function",
            {
                "Environment": {
                    "Variables": assertions.Match.object_like(
                        {
                            "POWERTOOLS_SERVICE_NAME": "third-places-core-dev",
                            "DATABASE_SCHEMA": "third_places",
                            "ENV": "dev",
                        }
                    ),
                },
            },
        )

    def test_lambda_uses_existing_shared_database_secret_by_default(self):
        template = _synth_template(stage="dev")
        resources = template.to_json()["Resources"]
        lambda_envs = [
            resource["Properties"]["Environment"]["Variables"]
            for resource in resources.values()
            if resource["Type"] == "AWS::Lambda::Function"
        ]

        assert len(lambda_envs) == 4
        for variables in lambda_envs:
            assert variables["DATABASE_SECRET_ID"] == "third-places/database-url-prod"
            assert "DATABASE_SECRET_ARN" not in variables
            assert "DATABASE_URL" not in variables

    def test_database_secret_name_context_overrides_default_secret_id(self):
        template = _synth_template(
            stage="dev",
            database_secret_name="third-places/custom-database-url",
        )
        resources = template.to_json()["Resources"]
        lambda_envs = [
            resource["Properties"]["Environment"]["Variables"]
            for resource in resources.values()
            if resource["Type"] == "AWS::Lambda::Function"
        ]

        for variables in lambda_envs:
            assert variables["DATABASE_SECRET_ID"] == "third-places/custom-database-url"

    def test_prod_log_level_is_info(self):
        template = _synth_template(stage="prod")
        template.has_resource_properties(
            "AWS::Lambda::Function",
            {
                "Environment": {
                    "Variables": assertions.Match.object_like(
                        {
                            "POWERTOOLS_LOG_LEVEL": "INFO",
                        }
                    ),
                },
            },
        )

    def test_dev_log_level_is_debug(self):
        template = _synth_template(stage="dev")
        template.has_resource_properties(
            "AWS::Lambda::Function",
            {
                "Environment": {
                    "Variables": assertions.Match.object_like(
                        {
                            "POWERTOOLS_LOG_LEVEL": "DEBUG",
                        }
                    ),
                },
            },
        )

    def test_api_gateway_created(self):
        template = _synth_template()
        template.resource_count_is("AWS::ApiGatewayV2::Api", 1)

    def test_locality_suggestion_route_created(self):
        template = _synth_template()
        template.has_resource_properties(
            "AWS::ApiGatewayV2::Route",
            {"RouteKey": "GET /api/localities/suggestions"},
        )

    def test_api_gateway_cors_configured(self):
        template = _synth_template()
        template.has_resource_properties(
            "AWS::ApiGatewayV2::Api",
            {
                "CorsConfiguration": assertions.Match.object_like(
                    {
                        "AllowMethods": ["*"],
                        "AllowOrigins": ["*"],
                    }
                ),
            },
        )

    def test_api_url_output_exists(self):
        template = _synth_template()
        template.has_output("ApiUrl", {})

    def test_stage_affects_function_name(self):
        template = _synth_template(stage="staging")
        template.has_resource_properties(
            "AWS::Lambda::Function",
            {
                "FunctionName": "third-places-core-staging",
            },
        )
        template.has_resource_properties(
            "AWS::Lambda::Function",
            {
                "FunctionName": "third-places-spatial-staging",
            },
        )
        template.has_resource_properties(
            "AWS::Lambda::Function",
            {
                "FunctionName": "third-places-pedestrian-live-staging",
            },
        )
        template.has_resource_properties(
            "AWS::Lambda::Function",
            {
                "FunctionName": "third-places-public-events-staging",
            },
        )

    def test_pedestrian_live_lambda_is_scheduled_every_15_minutes(self):
        template = _synth_template(stage="prod")
        template.has_resource_properties(
            "AWS::Events::Rule",
            {
                "ScheduleExpression": "rate(15 minutes)",
                "State": "ENABLED",
            },
        )
        template.has_resource_properties(
            "AWS::Lambda::Permission",
            {
                "Action": "lambda:InvokeFunction",
                "Principal": "events.amazonaws.com",
            },
        )

    def test_public_events_lambda_is_scheduled_in_melbourne_time(self):
        template = _synth_template(stage="prod")
        template.has_resource_properties(
            "AWS::Lambda::Function",
            {
                "FunctionName": "third-places-public-events-prod",
                "Handler": "jobs.public_events.handler",
                "Timeout": 900,
                "Environment": {
                    "Variables": assertions.Match.object_like(
                        {
                            "EVENTFINDA_SECRET_ID": "third-places/eventfinda-prod",
                            "POWERTOOLS_SERVICE_NAME": "third-places-public-events-prod",
                        }
                    ),
                },
            },
        )
        template.has_resource_properties(
            "AWS::Scheduler::Schedule",
            {
                "ScheduleExpression": "cron(0 2,14 * * ? *)",
                "ScheduleExpressionTimezone": "Australia/Melbourne",
                "State": "ENABLED",
            },
        )

    def test_epic3_mood_routes_created(self):
        template = _synth_template()
        template.has_resource_properties(
            "AWS::ApiGatewayV2::Route",
            {"RouteKey": "GET /api/mood-tags"},
        )
        template.has_resource_properties(
            "AWS::ApiGatewayV2::Route",
            {"RouteKey": "GET /api/places/{place_id}/mood-tags"},
        )
        template.has_resource_properties(
            "AWS::ApiGatewayV2::Route",
            {"RouteKey": "POST /api/places/{place_id}/mood-tags"},
        )

    def test_historical_traffic_route_created(self):
        template = _synth_template()
        template.has_resource_properties(
            "AWS::ApiGatewayV2::Route",
            {"RouteKey": "GET /api/places/{place_id}/historical-traffic"},
        )

    def test_place_busyness_route_created(self):
        template = _synth_template()
        template.has_resource_properties(
            "AWS::ApiGatewayV2::Route",
            {"RouteKey": "GET /api/places/{place_id}/busyness"},
        )
        template.has_resource_properties(
            "AWS::ApiGatewayV2::Route",
            {"RouteKey": "GET /api/places/{place_id}/historical-traffic"},
        )
        template.has_resource_properties(
            "AWS::ApiGatewayV2::Route",
            {"RouteKey": "GET /api/pedestrian-live/{sensor_id}"},
        )

    def test_event_routes_created(self):
        template = _synth_template()
        for route_key in (
            "GET /api/public-events",
            "GET /api/community-events",
            "POST /api/community-events",
            "GET /api/event-location-options",
        ):
            template.has_resource_properties(
                "AWS::ApiGatewayV2::Route",
                {"RouteKey": route_key},
            )

    def test_code_bundle_includes_raw_data_for_events(self, tmp_path):
        bundler = _CodeBundling()

        assert bundler.try_bundle(str(tmp_path), image=None)

        assert (tmp_path / "raw_data" / "public_event_2026-04-29_to_2026-05-29.csv").exists()
        assert (tmp_path / "raw_data" / "community_event.csv").exists()
        assert (tmp_path / "api" / "events.py").exists()
