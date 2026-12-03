#!/usr/bin/env bash
set -euo pipefail

# This intentionally destructive action deletes notice data, attachments, frontend files,
# both CloudFormation stacks, and the deployment package. It requires an explicit --force.
if [[ "${1:-}" != "--force" ]]; then
  echo "Refusing to delete resources. Re-run: ./scripts/cleanup.sh --force"
  exit 2
fi

readonly REGION="ap-south-1"
readonly APP_STACK="campusbulletin-infrastructure"
readonly BOOTSTRAP_STACK="campusbulletin-artifacts"
output() { aws cloudformation describe-stacks --region "$REGION" --stack-name "$APP_STACK" --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue" --output text; }

attachments_bucket="$(output AttachmentsBucketName)"
frontend_bucket="$(output FrontendBucketName)"
echo "Permanently removing notice attachments and frontend files..."
aws s3 rm "s3://$attachments_bucket" --recursive --region "$REGION"
aws s3 rm "s3://$frontend_bucket" --recursive --region "$REGION"

echo "Deleting application stack..."
aws cloudformation delete-stack --region "$REGION" --stack-name "$APP_STACK"
aws cloudformation wait stack-delete-complete --region "$REGION" --stack-name "$APP_STACK"

artifact_bucket="$(aws cloudformation describe-stacks --region "$REGION" --stack-name "$BOOTSTRAP_STACK" --query 'Stacks[0].Outputs[?OutputKey==`ArtifactBucketName`].OutputValue' --output text)"
aws s3 rm "s3://$artifact_bucket" --recursive --region "$REGION"
echo "Deleting artifact stack..."
aws cloudformation delete-stack --region "$REGION" --stack-name "$BOOTSTRAP_STACK"
aws cloudformation wait stack-delete-complete --region "$REGION" --stack-name "$BOOTSTRAP_STACK"
echo "Cleanup complete."
