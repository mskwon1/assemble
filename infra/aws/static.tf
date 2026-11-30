resource "aws_s3_bucket" "assets" {
  bucket_prefix = "${local.app}-assets-"
}

resource "aws_s3_bucket_public_access_block" "assets" {
  bucket                  = aws_s3_bucket.assets.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "terraform_data" "assets" {
  triggers_replace = [
    aws_s3_bucket.assets.id,
    filesha256("${path.module}/../../scripts/publish-assets.mjs"),
    sha256(jsonencode({ for key in fileset(local.public_assets, "**") : key => filesha256("${local.public_assets}/${key}") }))
  ]
  provisioner "local-exec" {
    working_dir = path.module
    command     = "node ../../scripts/publish-assets.mjs"
    environment = {
      ASSET_DIRECTORY = abspath(local.public_assets)
      ASSET_BUCKET    = aws_s3_bucket.assets.id
    }
  }
}

resource "aws_cloudfront_origin_access_control" "assets" {
  name                              = "${local.app}-assets"
  origin_access_control_origin_type = "s3"
  signing_behavior                  = "always"
  signing_protocol                  = "sigv4"
}

data "aws_cloudfront_cache_policy" "dynamic" { name = "Managed-CachingDisabled" }
data "aws_cloudfront_cache_policy" "assets" { name = "Managed-CachingOptimized" }
data "aws_cloudfront_origin_request_policy" "api" { name = "Managed-AllViewerExceptHostHeader" }

resource "aws_cloudfront_distribution" "app" {
  enabled         = true
  price_class     = "PriceClass_200"
  aliases         = [for domain in local.domains : domain.hostname]
  is_ipv6_enabled = var.site_domain != null

  origin {
    domain_name              = aws_s3_bucket.assets.bucket_regional_domain_name
    origin_id                = "assets"
    origin_access_control_id = aws_cloudfront_origin_access_control.assets.id
  }

  origin {
    domain_name = trimprefix(aws_apigatewayv2_api.web.api_endpoint, "https://")
    origin_id   = "api"
    custom_origin_config {
      http_port              = 80
      https_port             = 443
      origin_protocol_policy = "https-only"
      origin_ssl_protocols   = ["TLSv1.2"]
    }
  }

  default_cache_behavior {
    target_origin_id         = "api"
    viewer_protocol_policy   = "redirect-to-https"
    allowed_methods          = ["GET", "HEAD", "OPTIONS", "PUT", "POST", "PATCH", "DELETE"]
    cached_methods           = ["GET", "HEAD"]
    cache_policy_id          = data.aws_cloudfront_cache_policy.dynamic.id
    origin_request_policy_id = data.aws_cloudfront_origin_request_policy.api.id
  }

  ordered_cache_behavior {
    path_pattern           = "/assets/*"
    target_origin_id       = "assets"
    viewer_protocol_policy = "redirect-to-https"
    allowed_methods        = ["GET", "HEAD"]
    cached_methods         = ["GET", "HEAD"]
    cache_policy_id        = data.aws_cloudfront_cache_policy.assets.id
    compress               = true
  }

  restrictions {
    geo_restriction { restriction_type = "none" }
  }
  viewer_certificate {
    cloudfront_default_certificate = var.site_domain == null
    acm_certificate_arn            = try(aws_acm_certificate_validation.site["web"].certificate_arn, null)
    ssl_support_method             = var.site_domain == null ? null : "sni-only"
    minimum_protocol_version       = var.site_domain == null ? "TLSv1" : "TLSv1.2_2021"
  }
}

resource "aws_s3_bucket_policy" "assets" {
  bucket = aws_s3_bucket.assets.id
  policy = jsonencode({ Version = "2012-10-17", Statement = [{
    Effect    = "Allow", Principal = { Service = "cloudfront.amazonaws.com" },
    Action    = "s3:GetObject", Resource = "${aws_s3_bucket.assets.arn}/assets/*",
    Condition = { StringEquals = { "AWS:SourceArn" = aws_cloudfront_distribution.app.arn } }
  }] })
  depends_on = [aws_s3_bucket_public_access_block.assets]
}
