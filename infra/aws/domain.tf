variable "site_domain" {
  description = "Custom web hostname and its authoritative Route 53 public hosted zone."
  type = object({
    hostname       = string
    hosted_zone_id = string
  })
  default = null
  validation {
    condition = var.site_domain == null ? true : (
      length(var.site_domain.hostname) <= 253 &&
      can(regex("^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\\.)+[a-z]([a-z0-9-]{0,61}[a-z0-9])?$", var.site_domain.hostname)) &&
      can(regex("^Z[A-Z0-9]+$", var.site_domain.hosted_zone_id))
    )
    error_message = "Use a lowercase DNS hostname and a Route 53 hosted zone ID."
  }
}

provider "aws" {
  alias  = "edge"
  region = "us-east-1"
  default_tags {
    tags = { Project = local.app }
  }
}

locals {
  domains = var.site_domain == null ? {} : { web = var.site_domain }
}

data "aws_route53_zone" "site" {
  for_each     = local.domains
  zone_id      = each.value.hosted_zone_id
  private_zone = false

  lifecycle {
    postcondition {
      condition     = !self.private_zone && endswith(each.value.hostname, ".${trimsuffix(self.name, ".")}")
      error_message = "The hostname must be under the selected public hosted zone."
    }
  }
}

resource "aws_acm_certificate" "site" {
  for_each          = local.domains
  provider          = aws.edge
  domain_name       = each.value.hostname
  validation_method = "DNS"
  lifecycle {
    create_before_destroy = true
  }
}

resource "aws_route53_record" "certificate" {
  for_each = local.domains
  zone_id  = data.aws_route53_zone.site[each.key].zone_id
  name     = one(aws_acm_certificate.site[each.key].domain_validation_options).resource_record_name
  type     = one(aws_acm_certificate.site[each.key].domain_validation_options).resource_record_type
  records  = [one(aws_acm_certificate.site[each.key].domain_validation_options).resource_record_value]
  ttl      = 300
}

resource "aws_acm_certificate_validation" "site" {
  for_each                = local.domains
  provider                = aws.edge
  certificate_arn         = aws_acm_certificate.site[each.key].arn
  validation_record_fqdns = [aws_route53_record.certificate[each.key].fqdn]
}

resource "aws_route53_record" "web" {
  for_each = var.site_domain == null ? toset([]) : toset(["A", "AAAA"])
  zone_id  = data.aws_route53_zone.site["web"].zone_id
  name     = var.site_domain.hostname
  type     = each.key
  alias {
    name                   = aws_cloudfront_distribution.app.domain_name
    zone_id                = aws_cloudfront_distribution.app.hosted_zone_id
    evaluate_target_health = false
  }
}
