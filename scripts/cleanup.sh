#!/usr/bin/env bash
set -euo pipefail

readonly REGION="ap-south-1"
readonly APP_STACK="campusbulletin-infrastructure"
readonly BOOTSTRAP_STACK="campusbulletin-artifacts"
mode="preview"

if [[ $# -gt 1 || ( $# -eq 1 && "$1" != "--execute" ) ]]; then
  echo "Usage: $0 [--execute]"
  echo "Default is a read-only preview. --execute permanently deletes CampusBulletin resources."
  exit 2
fi
[[ "${1:-}" == "--execute" ]] && mode="execute"

for tool in aws python3; do
  command -v "$tool" >/dev/null 2>&1 || { echo "Required tool missing: $tool" >&2; exit 127; }
done

identity="$(aws sts get-caller-identity --region "$REGION" --output json)"
account_id="$(python3 -c 'import json,sys; print(json.load(sys.stdin)["Account"])' <<< "$identity")"
caller_arn="$(python3 -c 'import json,sys; print(json.load(sys.stdin)["Arn"])' <<< "$identity")"
[[ "$account_id" =~ ^[0-9]{12}$ ]] || { echo "Could not verify AWS account. Refusing." >&2; exit 1; }
configured_region="$(aws configure get region 2>/dev/null || true)"
if [[ -n "$configured_region" && "$configured_region" != "$REGION" ]]; then
  echo "Configured AWS CLI region is $configured_region; expected $REGION. Refusing." >&2
  exit 1
fi

stack_status() {
  aws cloudformation describe-stacks --region "$REGION" --stack-name "$1" --query 'Stacks[0].StackStatus' --output text
}
stack_output() {
  aws cloudformation describe-stacks --region "$REGION" --stack-name "$1" --query "Stacks[0].Outputs[?OutputKey=='$2'].OutputValue | [0]" --output text
}
require_deletable_stack() {
  case "$1" in
    CREATE_COMPLETE|UPDATE_COMPLETE|UPDATE_ROLLBACK_COMPLETE|IMPORT_COMPLETE|IMPORT_ROLLBACK_COMPLETE) ;;
    *) echo "Stack $2 is in state $1; refusing cleanup." >&2; exit 1 ;;
  esac
}

app_status="$(stack_status "$APP_STACK")"
bootstrap_status="$(stack_status "$BOOTSTRAP_STACK")"
require_deletable_stack "$app_status" "$APP_STACK"
require_deletable_stack "$bootstrap_status" "$BOOTSTRAP_STACK"

attachments_bucket="$(stack_output "$APP_STACK" AttachmentsBucketName)"
frontend_bucket="$(stack_output "$APP_STACK" FrontendBucketName)"
artifact_bucket="$(stack_output "$BOOTSTRAP_STACK" ArtifactBucketName)"
[[ "$attachments_bucket" == "campusbulletin-attachments-$account_id-$REGION" ]] || { echo "Unexpected attachment bucket; refusing." >&2; exit 1; }
[[ "$frontend_bucket" == "campusbulletin-frontend-$account_id-$REGION" ]] || { echo "Unexpected frontend bucket; refusing." >&2; exit 1; }
[[ "$artifact_bucket" == "campusbulletin-artifacts-$account_id-$REGION" ]] || { echo "Unexpected artifact bucket; refusing." >&2; exit 1; }

echo "CampusBulletin cleanup: $mode"
echo "AWS account: $account_id"
echo "Caller: $caller_arn"
echo "Region: $REGION"
echo "Application stack: $APP_STACK ($app_status)"
echo "Bootstrap stack: $BOOTSTRAP_STACK ($bootstrap_status)"
echo "Buckets to empty:"
for bucket in "$attachments_bucket" "$frontend_bucket" "$artifact_bucket"; do
  versioning="$(aws s3api get-bucket-versioning --bucket "$bucket" --region "$REGION" --query Status --output text 2>/dev/null || true)"
  [[ "$versioning" == "None" || -z "$versioning" ]] && versioning="unversioned"
  counts="$(python3 - "$bucket" "$REGION" <<'PYCOUNT'
import json
import subprocess
import sys
bucket, region = sys.argv[1], sys.argv[2]
key_marker = version_marker = None
total = 0
while True:
    args = ["aws", "s3api", "list-object-versions", "--bucket", bucket, "--region", region, "--output", "json"]
    if key_marker:
        args += ["--key-marker", key_marker]
    if version_marker:
        args += ["--version-id-marker", version_marker]
    page = json.loads(subprocess.run(args, check=True, capture_output=True, text=True).stdout)
    total += len(page.get("Versions", [])) + len(page.get("DeleteMarkers", []))
    if not page.get("IsTruncated"):
        break
    key_marker = page.get("NextKeyMarker")
    version_marker = page.get("NextVersionIdMarker")
print(total)
PYCOUNT
)"
  echo "  - $bucket (versioning: $versioning; object versions/delete markers: $counts)"
  echo "  - $bucket (versioning: $versioning; current objects: $current_count; versions/delete markers: $version_count)"
done

echo "This permanently deletes all objects and versions in these buckets, then deletes both stacks."
if [[ "$mode" == "preview" ]]; then
  echo "Preview only. No resources or data were changed."
  echo "After reviewing the targets, run: $0 --execute"
  exit 0
fi

expected="DELETE $APP_STACK $account_id"
read -r -p "Type exactly '$expected' to permanently delete these resources: " confirmation
if [[ "$confirmation" != "$expected" ]]; then
  echo "Confirmation did not match. Nothing was deleted."
  exit 1
fi

empty_bucket_all_versions() {
  local bucket="$1"
  echo "Deleting all object versions and delete markers from $bucket..."
  python3 - "$bucket" "$REGION" <<'PY'
import json
import subprocess
import sys

bucket, region = sys.argv[1], sys.argv[2]
result = subprocess.run(
    ["aws", "s3api", "list-object-versions", "--bucket", bucket, "--region", region, "--output", "json"],
    check=True, capture_output=True, text=True,
)
total = 0
key_marker = version_marker = None
while True:
    args = ["aws", "s3api", "list-object-versions", "--bucket", bucket, "--region", region, "--output", "json"]
    if key_marker:
        args += ["--key-marker", key_marker]
    if version_marker:
        args += ["--version-id-marker", version_marker]
    data = json.loads(subprocess.run(args, check=True, capture_output=True, text=True).stdout)
    objects = [
        {"Key": item["Key"], "VersionId": item["VersionId"]}
        for item in data.get("Versions", []) + data.get("DeleteMarkers", [])
    ]
    for offset in range(0, len(objects), 1000):
        payload = json.dumps({"Objects": objects[offset:offset + 1000], "Quiet": True})
        subprocess.run(
            ["aws", "s3api", "delete-objects", "--bucket", bucket, "--region", region, "--delete", payload],
            check=True,
        )
    total += len(objects)
    if not data.get("IsTruncated"):
        break
    key_marker = data.get("NextKeyMarker")
    version_marker = data.get("NextVersionIdMarker")
print(f"Deleted {total} object versions/delete markers from {bucket}.")
PY
}

empty_bucket_all_versions "$attachments_bucket"
empty_bucket_all_versions "$frontend_bucket"
empty_bucket_all_versions "$artifact_bucket"

echo "Deleting application stack..."
aws cloudformation delete-stack --region "$REGION" --stack-name "$APP_STACK"
aws cloudformation wait stack-delete-complete --region "$REGION" --stack-name "$APP_STACK"

echo "Deleting bootstrap stack..."
aws cloudformation delete-stack --region "$REGION" --stack-name "$BOOTSTRAP_STACK"
aws cloudformation wait stack-delete-complete --region "$REGION" --stack-name "$BOOTSTRAP_STACK"

echo "CampusBulletin cleanup completed for account $account_id in $REGION."
