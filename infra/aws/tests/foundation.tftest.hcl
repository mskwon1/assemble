mock_provider "aws" {}
mock_provider "aws" { alias = "edge" }

run "custom_domain" {
  command = plan
  variables { site_domain = { hostname = "assemble.mskwon.in", hosted_zone_id = "Z123456789" } }
  override_data {
    target = data.aws_route53_zone.site["web"]
    values = { name = "mskwon.in.", private_zone = false }
  }
  assert {
    condition = (
      output.public_url == "https://assemble.mskwon.in" &&
      output.oauth_callback == "https://assemble.mskwon.in/api/auth/callback/discord" &&
      aws_cloudfront_distribution.app.is_ipv6_enabled &&
      contains(aws_cloudfront_distribution.app.aliases, "assemble.mskwon.in") &&
      length(aws_route53_record.web) == 2
    )
    error_message = "The selected hostname must serve both the website and OAuth over HTTPS."
  }
}

run "invalid_hostname" {
  command = plan
  variables { site_domain = { hostname = "*.example.org", hosted_zone_id = "Z123456789" } }
  expect_failures = [var.site_domain]
}

run "before_migration" {
  command = plan
  assert {
    condition     = !aws_lambda_event_source_mapping.wake.enabled && alltrue([for job in aws_scheduler_schedule.jobs : job.state == "DISABLED"])
    error_message = "Remote processing must start disabled."
  }
  assert {
    condition     = length(fileset(local.public_assets, "**")) > 0 && aws_s3_bucket_public_access_block.assets.block_public_policy
    error_message = "Build private, nonempty frontend assets before deployment."
  }
}

run "operational" {
  command = plan
  variables { enable_processing = true }
  assert {
    condition     = aws_lambda_event_source_mapping.wake.enabled && aws_scheduler_schedule.jobs["sweep"].schedule_expression == "rate(1 minute)" && aws_scheduler_schedule.jobs["steam"].state == "ENABLED" && aws_scheduler_schedule.jobs["profiles"].schedule_expression == "cron(0 4 * * ? *)" && aws_scheduler_schedule.jobs["profiles"].schedule_expression_timezone == "Asia/Seoul" && aws_scheduler_schedule.jobs["profiles"].state == "ENABLED"
    error_message = "Enable the queue, minute recovery and separate Steam schedule together."
  }
  assert {
    condition     = aws_sqs_queue.wake.visibility_timeout_seconds >= 6 * aws_lambda_function.app["worker"].timeout && aws_lambda_function.app["steam"].timeout < 300
    error_message = "Workers must finish within the redelivery and scheduling windows."
  }
}
