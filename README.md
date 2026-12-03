# CampusBulletin — Digital College Noticeboard

CampusBulletin is a college noticeboard application. Administrators can create, edit, delete, schedule and expire notices. Students can browse currently published notices without signing in.

## Architecture

```text
Browser → S3 static website → Express REST API → DynamoDB + private S3 attachments
EventBridge (optional, disabled by default) → Lambda lifecycle worker → DynamoDB → SNS email
```

| AWS service | Purpose |
|---|---|
| S3 | Static frontend hosting, private notice attachments, and private Lambda deployment artifacts. |
| DynamoDB | Stores notices and their lifecycle/notification state using on-demand capacity. |
| Lambda | Publishes due notices, retries email notifications and expires old notices. |
| EventBridge | Optional five-minute Lambda trigger; disabled by default. |
| SNS | Sends publication notifications to confirmed email subscribers. |
| IAM | Grants service roles only the permissions they need. |
| CloudWatch Logs | Stores Lambda execution logs with 14-day retention. |

The CloudFormation templates target Asia Pacific (Mumbai), ap-south-1. They do not create EC2, NAT Gateway, CloudFront, customer-managed KMS keys, backups or replicas. The Express API is not deployed by the infrastructure script; run it locally for the current demonstration or host it separately later.

## Local development

Requirements: Node.js 20 or later and npm.

Start the backend:

```bash
cd backend
cp .env.example .env
npm install
npm start
```

Serve the frontend in another terminal, for example with VS Code Live Server or:

```bash
cd frontend
npx serve .
```

Open the frontend URL. The default API URL is http://localhost:3000. Local mode stores data in memory and resets when the API restarts. The local administrator key is local-demo-key unless ADMIN_API_KEY is changed.

When an empty local store starts, the app seeds ten demo notices: seven active published, two scheduled and one expired. Seeding is local-mode only and does not overwrite existing notices.

Run backend and Lambda tests:

```bash
cd backend
npm test
```

## API overview

Public endpoints: GET /api/notices and GET /api/notices/:id (only active published notices).

Administrator endpoints require the x-admin-key header: POST /api/notices (multipart attachment), PUT /api/notices/:id, DELETE /api/notices/:id, GET /api/admin/notices, and GET /api/admin/stats.

Attachments are PDF, JPG or PNG, with a default 5 MB limit. In AWS mode, the API returns short-lived S3 download URLs; attachment objects remain private.

## DynamoDB and notification lifecycle

The CollegeNotices table uses noticeId (String) as its partition key and on-demand billing. It has three GSIs:

| Index | Partition key | Sort key | Purpose |
|---|---|---|---|
| status-publishAt-index | status | publishAt | Finds scheduled notices whose publish time is due. |
| status-expiresAt-index | status | expiresAt | Finds published notices whose expiry time is due. |
| notificationStatus-notificationNextAttemptAt-index | notificationStatus | notificationNextAttemptAt | Finds pending notifications and abandoned processing claims ready for retry. |

Dates are ISO-8601 UTC strings. When a scheduled notice is published, Lambda creates an outbox state on the same item: PENDING, PROCESSING or SENT. Claims use a ten-minute recoverable lease, retry backoff and bounded concurrency.

SNS and DynamoDB do not share an atomic transaction. If SNS accepts a message but Lambda fails before recording SENT, a retry can produce a duplicate email. Messages include a stable notice reference to help identify duplicates.

See infrastructure/dynamodb-schema.md for the full table schema.

## AWS validation and deployment

Do not deploy until you have reviewed AWS pricing, your account and region, and the proposed change sets. The templates create billable resources even when usage is low. Free Tier eligibility and prices vary by account, region, service and usage; this project does not guarantee zero cost.

Prerequisites: AWS CLI installed and authenticated locally, Node.js/npm, zip, and an IAM identity permitted to validate templates, manage the named CloudFormation stacks, upload to the artifact bucket and pass the Lambda role as required.

The scripts use your local AWS CLI identity. Never put access keys, secret keys, session tokens or passwords in source files, GitHub, command arguments or ChatGPT.

First run validation:

```bash
chmod +x scripts/*.sh
./scripts/validate.sh
```

The deployment script defaults to validation/plan mode. It verifies the AWS account and region and runs validation; it does not create stacks, buckets, uploads or change sets:

```bash
./scripts/deploy.sh
```

Only after reviewing costs and deciding to proceed, explicitly request execution:

```bash
./scripts/deploy.sh --execute
```

Execution creates a bootstrap change set, displays the resource changes and requires you to type the exact bootstrap stack name. It then packages and uploads the Lambda artifact, creates the application change set, displays its changes and requires the exact application stack name before execution.

The EventBridge schedule remains disabled unless explicitly enabled:

```bash
./scripts/deploy.sh --execute --enable-lifecycle-schedule
```

To request an SNS email subscription, provide an address; AWS sends a confirmation email that the recipient must approve:

```bash
./scripts/deploy.sh --execute --email you@example.com
```

The schedule is disabled by default. While disabled, scheduled publishing and expiry do not happen automatically; invoke Lambda manually for lifecycle testing. Enabling the schedule creates a recurring EventBridge rule at five-minute intervals and may incur charges.

### Resources created by CloudFormation

- DynamoDB table CollegeNotices with three GSIs and on-demand billing.
- Private S3 attachment bucket.
- Public-read S3 static website bucket (only frontend assets belong here).
- Private S3 artifact bucket created by the bootstrap stack.
- SNS topic and optional email subscription.
- Node.js 24 ARM64 Lambda function (128 MB, 30-second timeout).
- EventBridge rule, disabled by default.
- Lambda IAM role, CloudWatch log group (14-day retention), and a managed policy for a future backend compute role.

The deploy script does not launch EC2, deploy the Express API or upload the frontend website files. Those are separate follow-up tasks and should not be assumed to be live after stack deployment.

### Backend configuration after infrastructure deployment

Use CloudFormation outputs to configure the backend. Attach the BackendAccessPolicyArn output to the IAM role of the backend compute environment when you choose to host it. Do not create long-lived IAM access keys for the application.

```ini
STORAGE_MODE=aws
AWS_REGION=ap-south-1
DYNAMODB_TABLE=CollegeNotices
S3_ATTACHMENTS_BUCKET=<AttachmentsBucketName output>
ADMIN_API_KEY=<long-random-secret>
PORT=3000
```

Update frontend/js/config.js with the actual HTTPS API URL before making the frontend available publicly. The S3 website endpoint itself is HTTP-only; use an HTTPS-capable hosting arrangement before using it for a public production deployment.

## Costs and safe cleanup

Potential charges include DynamoDB reads/writes and index storage, Lambda invocations and duration, EventBridge invocations, S3 storage/requests/data transfer, CloudWatch logs and SNS deliveries. The templates avoid EC2, NAT Gateway and CloudFront, but this does not guarantee a zero bill. Review current AWS pricing and your account's Free Tier/credits before approving deployment. Set an AWS Budget/alert if available.

The cleanup script is read-only by default. It verifies the AWS account and region, checks both stack states, confirms bucket names match this project/account, and previews object/version counts:

```bash
./scripts/cleanup.sh
```

Only after reviewing the preview and deciding to permanently delete notices, attachments, frontend objects, deployment artifacts and both CloudFormation stacks:

```bash
./scripts/cleanup.sh --execute
```

It then requires the exact phrase DELETE campusbulletin-infrastructure followed by the 12-digit AWS account ID. The script removes object versions and delete markers as well as current objects so versioned buckets can be emptied. Do not run execution mode if you need any project data. Cleanup targets only the two named CampusBulletin stacks and their three verified buckets.

## Verification checklist

- Create an immediate notice and confirm it appears on the public board.
- Upload a PDF/JPG/PNG and open its attachment through the API.
- Create a future notice and confirm it is visible only to administrators while scheduled.
- Invoke Lambda after the publish time and confirm the status becomes PUBLISHED.
- Invoke Lambda after expiry and confirm the status becomes EXPIRED.
- Confirm an SNS email subscription and test a publication notification.
- Simulate an SNS failure and verify the notification returns to PENDING with a later retry time.
- Verify repeated/concurrent Lambda runs do not claim the same notification simultaneously.

## Limitations and future work

The administrator API key is suitable for a controlled course demonstration, not production identity management. Production extensions could add Cognito, department-specific roles, audit history, HTTPS hosting/CDN, and attachment malware scanning.
