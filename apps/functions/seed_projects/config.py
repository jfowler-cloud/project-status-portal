"""Central application configuration. All values overridable via environment variables."""
from pydantic_settings import BaseSettings, SettingsConfigDict
from typing import Literal
from pathlib import Path


class AppConfig(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(Path(__file__).parent.parent.parent.parent / ".env"),
        extra="ignore",
    )

    # Deployment
    deployment_tier: Literal["testing", "optimized", "premium"] = "testing"
    aws_region: str = "us-east-1"

    # DynamoDB tables — no defaults; Pydantic raises ValidationError if missing
    psp_projects_table: str
    psp_test_runs_table: str
    psp_project_runs_table: str
    psp_findings_table: str
    psp_complex_fix_runs_table: str
    psp_config_table: str

    # S3
    artifacts_bucket: str = "psp-artifacts"

    # Step Functions
    workflow_arn: str = ""

    # Models (set by CDK as env vars)
    fix_agent_model: str = "us.anthropic.claude-haiku-4-5-20251001-v1:0"
    complex_fix_agent_model: str = "us.anthropic.claude-opus-4-5-20251101-v1:0"

    # Bedrock
    bedrock_max_tokens: int = 8192
    bedrock_temperature: float = 0.1

    # GitHub
    github_token_secret_name: str = "psp/github-pat"

    # Slack
    slack_webhook_parameter_name: str = "psp/slack-webhook-url"

    # CodeBuild
    test_runner_project: str = "PSP-TestRunner"
    fix_agent_project: str = "PSP-FixAgent"
    complex_fix_agent_project: str = "PSP-ComplexFixAgent"

    # Findings config
    coverage_drop_threshold_percent: float = 5.0
    max_consecutive_setup_failures: int = 3


app_config = AppConfig()
