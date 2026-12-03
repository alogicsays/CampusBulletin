# DynamoDB schema

Create a table named `CollegeNotices` with `noticeId` as the **String partition key**. Use on-demand capacity for a college demonstration.

Create these global secondary indexes (all project all attributes):

| Index name | Partition key | Sort key | Purpose |
|---|---|---|---|
| `status-publishAt-index` | `status` (String) | `publishAt` (String) | Lambda finds due `SCHEDULED` notices. |
| `status-expiresAt-index` | `status` (String) | `expiresAt` (String) | Lambda finds expired `PUBLISHED` notices. |
| `notificationStatus-notificationNextAttemptAt-index` | `notificationStatus` (String) | `notificationNextAttemptAt` (String) | Lambda retries `PENDING` notifications and recovers abandoned `PROCESSING` claims after their lease. |

All dates are ISO-8601 UTC strings, whose lexical order matches chronological order. Do **not** enable DynamoDB TTL as the status/lifecycle mechanism; the Lambda explicitly changes status to `EXPIRED`.

When a scheduled notice becomes published, Lambda creates an outbox state on the same item: `PENDING`, `PROCESSING`, or `SENT`. `notificationNextAttemptAt`, `notificationLeaseUntil`, and `notificationAttemptCount` make failed SNS calls retryable without a second table. SNS and DynamoDB cannot form one atomic transaction, so a crash after SNS accepts an email but before DynamoDB confirms it can result in a duplicate retry; every message includes the stable notice reference for diagnosis.
