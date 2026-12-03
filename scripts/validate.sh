#!/usr/bin/env bash
set -euo pipefail

readonly ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
readonly REGION="ap-south-1"

require() {
  command -v "$1" >/dev/null 2>&1 || { echo "Required tool missing: $1" >&2; exit 127; }
}

require aws
require node
require npm

echo "Checking shell script syntax..."
bash -n "$ROOT_DIR/scripts/deploy.sh" "$ROOT_DIR/scripts/cleanup.sh" "$ROOT_DIR/scripts/validate.sh"

echo "Checking JavaScript syntax..."
while IFS= read -r -d '' file; do
  node --check "$file"
done < <(find "$ROOT_DIR/backend/src" "$ROOT_DIR/lambda" -type f -name '*.js' -print0)

echo "Validating CloudFormation templates in $REGION..."
aws cloudformation validate-template --region "$REGION" --template-body "file://$ROOT_DIR/infrastructure/bootstrap-artifacts.yml" >/dev/null
aws cloudformation validate-template --region "$REGION" --template-body "file://$ROOT_DIR/infrastructure/campusbulletin.yml" >/dev/null

echo "Validation passed. No AWS resources were created or modified."
