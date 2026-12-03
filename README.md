# Digital College Noticeboard

A college-ready noticeboard that lets administrators create, schedule, publish, expire, and manage institutional notices. Students see only currently published, non-expired notices without signing in.

## Problem and solution

Paper notice boards are difficult to update and do not reach students remotely. This application centralizes communication, preserves a planned publishing time, and automatically removes expired items. It uses a lightweight static frontend and a Node.js REST API so the architecture stays easy to demonstrate in a viva.

## Architecture

```text
Browser → S3 static website → EC2 Express API → DynamoDB + S3 attachments
EventBridge (1 minute) → Lambda lifecycle worker → DynamoDB → SNS email
```

| Service | Role |
|---|---|
| S3 | Hosts `frontend/` and stores PDF/JPG/PNG attachments. |
| EC2 | Runs the Express REST API under an IAM instance role. |
| DynamoDB | Stores notices and lifecycle status. |
| Lambda | Publishes due notices and expires old notices. |
| EventBridge | Invokes Lambda once per minute. |
| SNS | Emails subscribers after a scheduled notice is published. |

## Local setup

Requirements: Node.js 20+. In one terminal:

```bash
cd backend
cp .env.example .env
npm install
npm start
```

Serve the `frontend` folder from a second terminal (or VS Code Live Server):

```bash
cd frontend
npx serve .
```

Open the displayed frontend URL. The default API URL is `http://localhost:3000`. In local mode data is in memory and resets whenever the API restarts; this is intentionally separate from AWS mode. Enter `local-demo-key` at the administrator prompt (or the value of `ADMIN_API_KEY`).

When local mode starts with no notices, it automatically adds ten records marked as demo content. They include seven active published notices, two scheduled notices, and one expired notice so the public board, filters, management screen, and statistics can be demonstrated immediately. Seeding never runs in `STORAGE_MODE=aws`, never overwrites existing local notices, and does not duplicate records within a running local environment.

Run checks:

```bash
cd backend
npm test
```

## API

Public endpoints: `GET /api/notices`, `GET /api/notices/:id` (only active published notices).

Administrator endpoints require `x-admin-key`: `POST /api/notices` (multipart attachment), `PUT /api/notices/:id`, `DELETE /api/notices/:id`, `GET /api/admin/notices`, and `GET /api/admin/stats`.

Attachments are limited to PDF, JPG, and PNG, with a 5 MB default limit. The AWS adapter returns short-lived S3 download URLs rather than exposing raw object keys.

## Database structure

Each item contains `noticeId`, `title`, `description`, `department`, `category`, `createdAt`, `updatedAt`, `publishAt`, `expiresAt`, `status`, `notificationSent`, and optional `attachment` metadata. See [the table schema](infrastructure/dynamodb-schema.md).

## AWS deployment

### CloudFormation automation (Mumbai)

The repository includes a deployment-ready CloudFormation workflow that creates the AWS infrastructure in `ap-south-1` only. It deliberately does **not** create EC2, a NAT gateway, CloudFront, customer-managed KMS keys, backups, or any database replicas. The backend can be deployed later and should receive the `BackendAccessPolicyArn` stack output on its compute role.

| Resource | Name or naming pattern | Why it exists |
|---|---|---|
| DynamoDB table | `CollegeNotices` | Matches `DYNAMODB_TABLE` and includes the exact `status-publishAt-index` and `status-expiresAt-index` lifecycle indexes. |
| Private attachment bucket | `campusbulletin-attachments-ACCOUNT-ap-south-1` | Matches `S3_ATTACHMENTS_BUCKET`; only object access under `attachments/` is granted. |
| Static frontend bucket | `campusbulletin-frontend-ACCOUNT-ap-south-1` | S3 website host for the existing HTML/CSS/JavaScript frontend. It is intentionally public-read so students can access the site. |
| Artifact bucket | `campusbulletin-artifacts-ACCOUNT-ap-south-1` | Private bootstrap bucket used only to upload the Lambda ZIP before the main stack exists. |
| SNS topic | `CampusBulletinNoticePublished` | Matches Lambda `SNS_TOPIC_ARN`; an email subscription is optional and must be confirmed. |
| Lambda | `CampusBulletinLifecycle` | Runs the existing `lambda/index.js` with `DYNAMODB_TABLE` and `SNS_TOPIC_ARN`. |
| EventBridge rule | `CampusBulletinLifecycleEveryMinute` | Invokes lifecycle processing every minute. |
| IAM | Lambda role plus future-backend managed policy | Least privilege for lifecycle DynamoDB/SNS/log access and future backend DynamoDB/S3 access. |

The `scripts/deploy.sh` workflow first validates both templates, deploys a small private artifact-bucket stack, packages the existing Lambda dependencies, uploads the ZIP, then deploys the main stack. It never reads or prints AWS credentials. It uses the account ID only to derive globally unique bucket names.

```bash
# Local syntax/CloudFormation validation only; creates no AWS resources.
aws cloudformation validate-template --region ap-south-1 --template-body file://infrastructure/bootstrap-artifacts.yml
aws cloudformation validate-template --region ap-south-1 --template-body file://infrastructure/campusbulletin.yml

# After reviewing the resource list and explicitly deciding to create resources:
chmod +x scripts/deploy.sh scripts/cleanup.sh
chmod +x scripts/validate.sh
./scripts/validate.sh
./scripts/deploy.sh

# Optional: creates an SNS email subscription. Confirm the AWS email afterwards.
./scripts/deploy.sh your-email@example.com
```

After the stack completes, configure a separately hosted backend with the returned values:

```ini
STORAGE_MODE=aws
AWS_REGION=ap-south-1
DYNAMODB_TABLE=CollegeNotices
S3_ATTACHMENTS_BUCKET=<AttachmentsBucketName stack output>
```

Before uploading the static frontend, change `frontend/js/config.js` to the future HTTPS backend API URL. The frontend bucket’s website endpoint is HTTP-only; add CloudFront later only if HTTPS/custom-domain delivery is needed.

### Cost and deletion notes

The table uses DynamoDB on-demand capacity, Lambda uses 128 MB ARM64, and the EventBridge rule has no scheduler infrastructure to manage. These are low-usage, free-tier-friendly choices, but are not a guarantee of zero cost. Potential charges can come from DynamoDB reads/writes and index storage, Lambda invocations/duration, EventBridge invocations above any allowance, S3 storage/requests/data transfer, CloudWatch log ingestion/storage, and SNS deliveries. Review current Mumbai pricing and your account’s Free Tier eligibility before deployment.

`scripts/cleanup.sh --force` is deliberately destructive: it deletes all attachment objects and frontend files, then deletes both stacks and the Lambda artifact. Do not run it while you need any notice data.

1. **DynamoDB:** Create `CollegeNotices` and both GSIs described in `infrastructure/dynamodb-schema.md`.
2. **S3 attachments:** Create a private bucket. Grant the EC2 role `s3:PutObject` and `s3:GetObject` on `attachments/*`; CORS is not required because the API makes uploads. Do not make attachments public.
3. **EC2 API:** Launch a free-tier-eligible instance where available, attach an IAM role with DynamoDB read/write and attachment S3 permissions, install Node.js 20, copy `backend/`, run `npm ci` (after generating a lockfile) or `npm install`, and create `.env`:
   ```ini
   STORAGE_MODE=aws
   AWS_REGION=ap-south-1
   DYNAMODB_TABLE=CollegeNotices
   S3_ATTACHMENTS_BUCKET=your-private-attachment-bucket
   ADMIN_API_KEY=use-a-long-random-value
   PORT=3000
   ```
   Place a reverse proxy/TLS endpoint in front of the API for public use and restrict the EC2 security group to HTTP(S)/SSH from appropriate sources.
4. **S3 frontend:** Create a separate static website bucket, upload `frontend/`, enable static website hosting (or CloudFront), and set `window.NOTICEBOARD_API_URL` in `frontend/js/config.js` to the HTTPS EC2 API URL. Configure API CORS to allow that frontend origin instead of `*` for production.
5. **SNS:** Create a standard topic, subscribe an email address, and confirm the email sent by AWS. Keep its ARN for Lambda.
6. **Lambda:** From `lambda/`, run `npm install`, zip `index.js`, `node_modules`, and `package.json`, then create a Node.js 20 Lambda. Set `DYNAMODB_TABLE` and `SNS_TOPIC_ARN`. Its IAM role needs `dynamodb:Query`, `dynamodb:UpdateItem` on the table/indexes and `sns:Publish` on the topic.
7. **EventBridge:** Create a scheduled rule with `rate(1 minute)` and make the Lambda its target. Permit EventBridge to invoke the Lambda when prompted.

The Lambda uses conditional DynamoDB updates. Only a worker that changes `SCHEDULED` to `PUBLISHED` may claim notification delivery, which prevents duplicate emails during overlapping/repeated EventBridge invocations. Review CloudWatch logs for failed SNS delivery. AWS pricing and Free Tier eligibility depend on account, region, and usage.

## Verification checklist

- Create an immediate notice; it appears on the public board.
- Upload a PDF/JPG/PNG and open its attachment link.
- Create a future notice; it appears as `SCHEDULED` only in admin.
- Set a short expiry; after the Lambda run it becomes `EXPIRED` and disappears publicly.
- Confirm the SNS subscription, schedule a notice, and verify the email arrives once.
- Invoke Lambda twice for the same due item; conditional updates leave status/email processing idempotent.
- Submit missing fields or expiry before publish time; API returns validation errors.

## Limits and next steps

The simple administrator key is suitable for a course demonstration, not production identity management. Future work could add Cognito, department-specific roles, audit history, CloudFront, and attachment malware scanning.
