#!/usr/bin/env bash
set -euo pipefail

# Default mode is read-only validation. --execute creates reviewed change sets and asks
# for an exact typed confirmation before executing each one; it never prints secrets.
readonly REGION="ap-south-1" BOOTSTRAP_STACK="campusbulletin-artifacts" APP_STACK="campusbulletin-infrastructure"
readonly ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
readonly BOOTSTRAP_TEMPLATE="$ROOT_DIR/infrastructure/bootstrap-artifacts.yml" APP_TEMPLATE="$ROOT_DIR/infrastructure/campusbulletin.yml"
mode="plan"; notification_email=""; enable_schedule="false"
while [[ $# -gt 0 ]]; do case "$1" in --execute) mode="execute";; --email) notification_email="${2:?--email requires a value}"; shift;; --enable-lifecycle-schedule) enable_schedule="true";; *) echo "Usage: $0 [--execute] [--email address] [--enable-lifecycle-schedule]"; exit 2;; esac; shift; done
require() { command -v "$1" >/dev/null 2>&1 || { echo "Required tool missing: $1" >&2; exit 127; }; }
require aws; require npm; require zip
aws --version
configured_region="$(aws configure get region 2>/dev/null || true)"
if [[ -n "$configured_region" && "$configured_region" != "$REGION" ]]; then echo "Configured AWS CLI region is $configured_region; expected $REGION. Refusing." >&2; exit 1; fi
account_id="$(aws sts get-caller-identity --region "$REGION" --query Account --output text)"
[[ "$account_id" =~ ^[0-9]{12}$ ]] || { echo "Unable to verify AWS credentials/account." >&2; exit 1; }
echo "Account: $account_id"; echo "Region: $REGION"; echo "Mode: $mode (no resource changes in plan mode)"
"$ROOT_DIR/scripts/validate.sh"
[[ "$mode" == "plan" ]] && { echo "Validation complete. No stacks, buckets, uploads, or change sets were created."; exit 0; }

stack_type() { aws cloudformation describe-stacks --region "$REGION" --stack-name "$1" >/dev/null 2>&1 && echo UPDATE || echo CREATE; }
review_changeset() { local stack="$1" template="$2" changeset="$3"; shift 3; aws cloudformation create-change-set --region "$REGION" --stack-name "$stack" --change-set-name "$changeset" --change-set-type "$(stack_type "$stack")" --template-body "file://$template" --capabilities CAPABILITY_NAMED_IAM "$@"; if ! aws cloudformation wait change-set-create-complete --region "$REGION" --stack-name "$stack" --change-set-name "$changeset"; then aws cloudformation describe-change-set --region "$REGION" --stack-name "$stack" --change-set-name "$changeset" --query '{Status:Status,Reason:StatusReason}' --output table || true; return 1; fi; aws cloudformation describe-change-set --region "$REGION" --stack-name "$stack" --change-set-name "$changeset" --query 'Changes[].{Action:ResourceChange.Action,Type:ResourceChange.ResourceType,LogicalId:ResourceChange.LogicalResourceId,Replacement:ResourceChange.Replacement}' --output table; }
confirm_execute() { local stack="$1"; read -r -p "Type the exact stack name ($stack) to execute this reviewed change set: " reply; [[ "$reply" == "$stack" ]] || { echo "Confirmation did not match; no change set executed."; exit 1; }; }

bootstrap_changeset="review-$(date +%Y%m%d%H%M%S)-bootstrap"; artifact_bucket="campusbulletin-artifacts-${account_id}-${REGION}"
echo "Creating bootstrap change set for review..."; review_changeset "$BOOTSTRAP_STACK" "$BOOTSTRAP_TEMPLATE" "$bootstrap_changeset" --parameters "ParameterKey=ArtifactBucketName,ParameterValue=$artifact_bucket"
confirm_execute "$BOOTSTRAP_STACK"; aws cloudformation execute-change-set --region "$REGION" --stack-name "$BOOTSTRAP_STACK" --change-set-name "$bootstrap_changeset"; aws cloudformation wait stack-create-complete --region "$REGION" --stack-name "$BOOTSTRAP_STACK" 2>/dev/null || aws cloudformation wait stack-update-complete --region "$REGION" --stack-name "$BOOTSTRAP_STACK"

package_dir="$(mktemp -d)"; trap 'rm -rf "$package_dir"' EXIT; artifact_key="lambda/campusbulletin-lifecycle-$(date +%Y%m%d%H%M%S).zip"
cp -R "$ROOT_DIR/lambda/." "$package_dir/"; npm install --omit=dev --prefix "$package_dir" >/dev/null; (cd "$package_dir" && zip -qr lifecycle.zip index.js lifecycle.js package.json node_modules)
aws s3 cp "$package_dir/lifecycle.zip" "s3://$artifact_bucket/$artifact_key" --region "$REGION"
app_changeset="review-$(date +%Y%m%d%H%M%S)-application"; parameters=(--parameters "ParameterKey=LambdaCodeBucket,ParameterValue=$artifact_bucket" "ParameterKey=LambdaCodeKey,ParameterValue=$artifact_key" "ParameterKey=EnableLifecycleSchedule,ParameterValue=$enable_schedule")
[[ -n "$notification_email" ]] && parameters+=("ParameterKey=NotificationEmail,ParameterValue=$notification_email")
echo "Creating application change set for review..."; review_changeset "$APP_STACK" "$APP_TEMPLATE" "$app_changeset" "${parameters[@]}"
confirm_execute "$APP_STACK"; aws cloudformation execute-change-set --region "$REGION" --stack-name "$APP_STACK" --change-set-name "$app_changeset"; aws cloudformation wait stack-create-complete --region "$REGION" --stack-name "$APP_STACK" 2>/dev/null || aws cloudformation wait stack-update-complete --region "$REGION" --stack-name "$APP_STACK"
aws cloudformation describe-stacks --region "$REGION" --stack-name "$APP_STACK" --query 'Stacks[0].Outputs' --output table
