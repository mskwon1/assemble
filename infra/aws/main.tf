terraform {
  required_version = ">= 1.9, < 2.0"
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.0"
    }
    archive = {
      source  = "hashicorp/archive"
      version = "~> 2.7"
    }
  }
}

provider "aws" {
  region = "ap-northeast-2"
  default_tags {
    tags = { Project = local.app }
  }
}

variable "enable_workspace_registration" {
  description = "Allow Discord server managers to register new workspaces after the migration has been verified."
  type        = bool
  default     = false
}

variable "enable_processing" {
  type        = bool
  default     = false
  description = "Enable the queue consumer, web wake signals and scheduled jobs after DB migration."
}

variable "config_version" {
  type        = number
  default     = 1
  description = "Actual SSM parameter version printed by the settings uploader."
  validation {
    condition     = var.config_version >= 1 && floor(var.config_version) == var.config_version
    error_message = "Use a positive SSM version."
  }
}

locals {
  app           = "assemble"
  parameter     = "/${local.app}/prod/runtime"
  artifacts     = "${path.module}/../../.artifacts/aws"
  origin        = var.site_domain == null ? "https://${aws_cloudfront_distribution.app.domain_name}" : "https://${var.site_domain.hostname}"
  public_assets = "${local.artifacts}/nitro/public/assets"
  roles         = toset(["web", "worker", "steam"])
  packages      = toset(["web", "worker"])
}

data "aws_caller_identity" "current" {}

data "archive_file" "package" {
  for_each         = local.packages
  type             = "zip"
  source_dir       = "${local.artifacts}/${each.key}"
  output_path      = "${local.artifacts}/${each.key}.zip"
  output_file_mode = "0644"
}

resource "aws_apigatewayv2_api" "web" {
  name          = local.app
  protocol_type = "HTTP"
}

resource "aws_apigatewayv2_stage" "web" {
  api_id      = aws_apigatewayv2_api.web.id
  name        = "$default"
  auto_deploy = true
  access_log_settings {
    destination_arn = aws_cloudwatch_log_group.api.arn
    format = jsonencode({
      requestId = "$context.requestId", status = "$context.status", latencyMs = "$context.responseLatency"
    })
  }
}

resource "aws_apigatewayv2_integration" "web" {
  api_id                 = aws_apigatewayv2_api.web.id
  integration_type       = "AWS_PROXY"
  integration_uri        = aws_lambda_function.app["web"].invoke_arn
  payload_format_version = "2.0"
  timeout_milliseconds   = 29000
}

resource "aws_apigatewayv2_route" "web" {
  api_id    = aws_apigatewayv2_api.web.id
  route_key = "$default"
  target    = "integrations/${aws_apigatewayv2_integration.web.id}"
}

resource "aws_lambda_permission" "web" {
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.app["web"].function_name
  principal     = "apigateway.amazonaws.com"
  source_arn    = "${aws_apigatewayv2_api.web.execution_arn}/*/*"
}

resource "aws_sqs_queue" "dead" {
  name                      = "${local.app}-dead"
  message_retention_seconds = 1209600
}

resource "aws_sqs_queue" "wake" {
  name                       = "${local.app}-wake"
  visibility_timeout_seconds = 360
  redrive_policy = jsonencode({
    deadLetterTargetArn = aws_sqs_queue.dead.arn
    maxReceiveCount     = 5
  })
}

resource "aws_iam_role" "lambda" {
  for_each = local.roles
  name     = "${local.app}-${each.key}"
  assume_role_policy = jsonencode({ Version = "2012-10-17", Statement = [{
    Effect = "Allow", Principal = { Service = "lambda.amazonaws.com" }, Action = "sts:AssumeRole"
  }] })
}

resource "aws_cloudwatch_log_group" "api" {
  name              = "/aws/apigateway/${local.app}"
  retention_in_days = 7
}

resource "aws_cloudwatch_log_metric_filter" "discord_attention" {
  name           = "AssembleDiscordAttention"
  log_group_name = aws_cloudwatch_log_group.lambda["worker"].name
  pattern        = "{ $.event = \"discord_work\" && $.outcome = \"attention\" }"
  metric_transformation {
    name          = "DiscordAttention"
    namespace     = "Assemble/Operations"
    value         = "1"
    default_value = 0
  }
}

resource "aws_cloudwatch_log_group" "lambda" {
  for_each          = local.roles
  name              = "/aws/lambda/${local.app}-${each.key}"
  retention_in_days = 7
}

resource "aws_iam_role_policy" "lambda" {
  for_each = local.roles
  role     = aws_iam_role.lambda[each.key].id
  policy = jsonencode({ Version = "2012-10-17", Statement = concat([
    { Effect = "Allow", Action = ["logs:CreateLogStream", "logs:PutLogEvents"], Resource = "${aws_cloudwatch_log_group.lambda[each.key].arn}:*" },
    { Effect = "Allow", Action = ["ssm:GetParameter"], Resource = "arn:aws:ssm:ap-northeast-2:${data.aws_caller_identity.current.account_id}:parameter${local.parameter}" }
    ], each.key == "steam" ? [] : [{
      Effect   = "Allow"
      Resource = aws_sqs_queue.wake.arn
      Action   = each.key == "web" ? ["sqs:SendMessage"] : ["sqs:ReceiveMessage", "sqs:DeleteMessage", "sqs:GetQueueAttributes", "sqs:SendMessage"]
  }]) })
}

resource "aws_lambda_function" "app" {
  for_each         = local.roles
  function_name    = "${local.app}-${each.key}"
  role             = aws_iam_role.lambda[each.key].arn
  filename         = data.archive_file.package[each.key == "web" ? "web" : "worker"].output_path
  source_code_hash = data.archive_file.package[each.key == "web" ? "web" : "worker"].output_base64sha256
  runtime          = "nodejs22.x"
  architectures    = ["x86_64"]
  handler          = "handler.handler"
  memory_size      = 512
  timeout          = each.key == "steam" ? 120 : each.key == "worker" ? 55 : 28
  environment {
    variables = {
      CONFIG_PARAMETER                       = local.parameter
      CONFIG_VERSION                         = tostring(var.config_version)
      BETTER_AUTH_URL                        = local.origin
      DISCORD_EVENTS_PUBLIC_ORIGIN           = local.origin
      DISCORD_WORKSPACE_REGISTRATION_ENABLED = tostring(var.enable_workspace_registration)
      WAKE_QUEUE_URL                         = each.key != "steam" && var.enable_processing ? aws_sqs_queue.wake.url : ""
      NODE_ENV                               = "production"
    }
  }
  depends_on = [aws_iam_role_policy.lambda, terraform_data.assets]
}

resource "aws_lambda_event_source_mapping" "wake" {
  event_source_arn                   = aws_sqs_queue.wake.arn
  function_name                      = aws_lambda_function.app["worker"].arn
  enabled                            = var.enable_processing
  batch_size                         = 1
  maximum_batching_window_in_seconds = 0
  scaling_config { maximum_concurrency = 2 }
}

resource "aws_iam_role" "scheduler" {
  name = "${local.app}-scheduler"
  assume_role_policy = jsonencode({ Version = "2012-10-17", Statement = [{
    Effect = "Allow", Principal = { Service = "scheduler.amazonaws.com" }, Action = "sts:AssumeRole"
  }] })
}

resource "aws_iam_role_policy" "scheduler" {
  role = aws_iam_role.scheduler.id
  policy = jsonencode({ Version = "2012-10-17", Statement = [{
    Effect = "Allow", Action = ["lambda:InvokeFunction"], Resource = [aws_lambda_function.app["worker"].arn, aws_lambda_function.app["steam"].arn]
  }] })
}

resource "aws_scheduler_schedule" "jobs" {
  for_each                     = { sweep = "rate(1 minute)", steam = "rate(5 minutes)", profiles = "cron(0 4 * * ? *)" }
  name                         = "${local.app}-${each.key}"
  schedule_expression          = each.value
  schedule_expression_timezone = each.key == "profiles" ? "Asia/Seoul" : "UTC"
  state                        = var.enable_processing ? "ENABLED" : "DISABLED"
  flexible_time_window { mode = "OFF" }
  target {
    arn      = aws_lambda_function.app[each.key == "steam" ? "steam" : "worker"].arn
    role_arn = aws_iam_role.scheduler.arn
    input    = jsonencode({ task = each.key })
    retry_policy {
      maximum_event_age_in_seconds = 60
      maximum_retry_attempts       = 0
    }
  }
  depends_on = [aws_iam_role_policy.scheduler]
}

resource "aws_lambda_function_event_invoke_config" "scheduled" {
  for_each                     = toset(["worker", "steam"])
  function_name                = aws_lambda_function.app[each.key].function_name
  maximum_retry_attempts       = 0
  maximum_event_age_in_seconds = 60
}

output "public_url" { value = local.origin }
output "oauth_callback" { value = "${local.origin}/api/auth/callback/discord" }
output "discord_interactions_url" { value = "${aws_apigatewayv2_api.web.api_endpoint}/api/discord/interactions" }
output "config_parameter" { value = local.parameter }
