# CampusBulletin — Viva Notes

## Explain the project simply

CampusBulletin is a digital college noticeboard. Staff can create notices immediately or schedule them for a future date. Students can view notices that are currently published. The system can automatically publish scheduled notices, send email alerts and mark old notices as expired.

## AWS services used

- **Amazon S3:** Hosts the static frontend. A separate private S3 bucket stores notice attachments, and another private bucket temporarily stores the Lambda deployment package.
- **Amazon DynamoDB:** Stores notice details and lifecycle/notification state using a managed NoSQL database with on-demand capacity.
- **AWS Lambda:** Runs the lifecycle logic to publish due notices, retry email notifications and expire old notices.
- **Amazon EventBridge:** Can invoke Lambda every five minutes. The schedule is disabled by default and must be explicitly enabled.
- **Amazon SNS:** Sends publication notifications to email subscribers after they confirm the subscription.
- **AWS IAM:** Uses roles and policies to grant services only the permissions they need.
- **Amazon CloudWatch Logs:** Stores Lambda execution logs with a configured retention period.

The current CloudFormation stack does not create EC2. The Express API runs locally for the project demonstration; backend hosting is a separate deployment step.

## Scheduled publishing workflow

1. An administrator creates a notice with a future publishAt timestamp.
2. DynamoDB stores it with status SCHEDULED.
3. When the Lambda lifecycle worker runs, it queries status-publishAt-index for due notices.
4. A conditional update changes the notice to PUBLISHED and creates a notification state of PENDING.
5. The worker claims the notification with a ten-minute lease and attempts to publish an SNS message.
6. On success, the notification state becomes SENT. On failure, it returns to PENDING with a later retry time.
7. The worker queries status-expiresAt-index and changes due published notices to EXPIRED.

EventBridge is configured for a five-minute interval but is disabled by default. While disabled, the Lambda must be invoked manually for lifecycle processing.

## How notification retries work

The notification outbox is stored on the notice item in DynamoDB. Its states are PENDING, PROCESSING and SENT. Conditional updates prevent two workers from claiming the same notification at the same time. A ten-minute lease allows another invocation to recover a claim abandoned by a crashed worker. Failed SNS calls are retried with backoff.

SNS delivery and the DynamoDB update cannot be one atomic transaction. If SNS accepts an email and Lambda crashes before recording SENT, a retry may send a duplicate. The message includes the notice reference so it can be identified.

## Why DynamoDB instead of a relational database?

DynamoDB is a managed NoSQL database. It avoids managing database servers and supports the key-based queries needed here through three global secondary indexes: scheduled publishing, expiry and notification retry.

## Why not use DynamoDB TTL for expiry?

DynamoDB TTL deletion is asynchronous and does not guarantee deletion at the exact expiry time. The application needs an explicit EXPIRED status, so the Lambda updates the record instead of relying on TTL.

## EC2 versus Lambda

EC2 is suitable for a continuously running API server. Lambda is event-driven and runs only when invoked, making it suitable for short lifecycle tasks. EC2 is not created by the current CloudFormation templates; the backend is demonstrated locally.

## How SNS works

Lambda publishes a message to an SNS topic. SNS distributes it to subscribed email addresses. Each email recipient must confirm the subscription before receiving notifications.

## Security

- AWS credentials are configured locally for deployment, not stored in source code.
- Lambda receives permissions through its IAM execution role.
- A future backend host should receive the backend IAM policy through its own role.
- Notice attachments remain in a private S3 bucket and are accessed through short-lived presigned URLs.
- Only the static frontend bucket is configured for public website reads.

## Cost controls

- DynamoDB uses on-demand billing.
- Lambda is configured with 128 MB memory and a 30-second timeout.
- EventBridge scheduling is disabled by default.
- The templates do not create EC2, NAT Gateway, CloudFront, customer-managed KMS keys, backups or replicas.
- AWS services can still incur charges; actual cost depends on region, account eligibility and usage.

## Likely viva questions

**Why use EventBridge?** It provides a managed schedule that can trigger the lifecycle Lambda without a continuously running scheduler server.

**How are duplicate notification claims avoided?** DynamoDB conditional updates allow only one worker to acquire the notification lease at a time.

**Can an email ever be sent twice?** Yes, in the narrow case where SNS accepts the message but Lambda crashes before recording the successful state in DynamoDB. SNS and DynamoDB do not share an atomic transaction.

**What happens if SNS fails?** The notification returns to PENDING with a later retry time. A later Lambda invocation can try again.

**Why use presigned URLs?** They provide temporary access to private S3 attachments without making the bucket public or exposing AWS credentials.

**Why is the EventBridge schedule disabled by default?** It avoids recurring invocations until the project owner has reviewed costs and deliberately enabled automatic processing.

**Does the current deployment create EC2?** No. The current CloudFormation templates create the database, buckets, SNS topic, Lambda, optional EventBridge schedule and IAM resources. The Express API is run locally until backend hosting is configured separately.
