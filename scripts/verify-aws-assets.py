"""Exercise the deployment command against local S3. Requires AWS CLI v2 and moto[server]."""
import os
import subprocess
import tempfile
from pathlib import Path

import boto3
from moto.server import ThreadedMotoServer


def verify():
    server = ThreadedMotoServer(ip_address="127.0.0.1", port=0, verbose=False)
    server.start()
    try:
        host, port = server.get_host_and_port()
        endpoint = f"http://{host}:{port}"
        region = "ap-northeast-2"
        bucket = "hamyeonhaji-fixture"
        s3 = boto3.client("s3", region_name=region, endpoint_url=endpoint,
                          aws_access_key_id="fixture", aws_secret_access_key="fixture")
        s3.create_bucket(Bucket=bucket, CreateBucketConfiguration={"LocationConstraint": region})
        with tempfile.TemporaryDirectory() as folder:
            env = dict(os.environ, AWS_ACCESS_KEY_ID="fixture", AWS_SECRET_ACCESS_KEY="fixture",
                       AWS_ENDPOINT_URL=endpoint, AWS_ENDPOINT_URL_S3=endpoint,
                       AWS_EC2_METADATA_DISABLED="true", AWS_IGNORE_CONFIGURED_ENDPOINT_URLS="false",
                       AWS_CONFIG_FILE=str(Path(folder, "config")), AWS_SHARED_CREDENTIALS_FILE=str(Path(folder, "credentials")),
                       ASSET_BUCKET=bucket)
            for key in ("AWS_PROFILE", "AWS_DEFAULT_PROFILE", "AWS_SESSION_TOKEN"):
                env.pop(key, None)
            for release in ("old", "new", "old"):
                directory = Path(folder, release)
                directory.mkdir(exist_ok=True)
                (directory / f"lazy-{release}.js").write_text(release, encoding="utf-8")
                (directory / f"style-{release}.css").write_text(release, encoding="utf-8")
                env["ASSET_DIRECTORY"] = str(directory)
                subprocess.run(["node", "scripts/publish-assets.mjs"], env=env, check=True)
            for release in ("old", "new"):
                for name, mime in [(f"lazy-{release}.js", "application/javascript"), (f"style-{release}.css", "text/css")]:
                    response = s3.get_object(Bucket=bucket, Key=f"assets/{name}")
                    assert response["Body"].read().decode() == release
                    assert response["ContentType"] == mime
        print("Passed two releases and rollback with AWS CLI against local S3")
    finally:
        server.stop()


if __name__ == "__main__":
    verify()
