# Viva notes

## Explain the project simply

Digital College Noticeboard is a web application that replaces a physical notice board. Staff create notices now or schedule them for later. Students see only notices that are currently published; a cloud function automatically expires old notices.

## Six AWS services

- **S3:** static frontend hosting and private attachment storage.
- **EC2:** runs the always-available Express API.
- **DynamoDB:** stores flexible notice metadata quickly without server management.
- **Lambda:** runs short lifecycle work without keeping another server running.
- **EventBridge:** calls Lambda on a one-minute schedule.
- **SNS:** delivers publication alerts to confirmed email subscribers.

## Scheduled publishing workflow

The admin saves a future `publishAt` time with status `SCHEDULED`. Every minute EventBridge starts Lambda. Lambda queries the DynamoDB index for scheduled items whose time is due, changes each item conditionally to `PUBLISHED`, and sends an SNS message. It similarly changes published notices whose `expiresAt` is due to `EXPIRED`. Conditional updates mean a retry cannot publish the same notice twice.

## EC2 versus Lambda

EC2 hosts the persistent API and responds to browser requests. Lambda is event-driven and runs only when EventBridge invokes it, so it is well suited to short scheduled maintenance work.

## Why DynamoDB?

It is managed, scalable, low-maintenance, and its indexes efficiently find notices by status and date. ISO UTC timestamps can be range-queried in chronological order.

## How SNS works

Lambda publishes a message to an SNS topic. SNS distributes it to its confirmed email subscribers. The recipient must click AWS’s confirmation email before messages can be received.

## Cloud concepts demonstrated

Managed services, serverless execution, on-demand scaling, loose coupling, IAM roles instead of embedded credentials, object storage, and pay-for-use components.

## Likely questions

**Why not use DynamoDB TTL?** TTL deletion is asynchronous and does not reliably happen at the requested time, while this project needs a visible `EXPIRED` status.

**How are duplicate notifications avoided?** Lambda uses DynamoDB conditional updates. Only the invocation that claims a scheduled notice can notify it.

**Where are credentials stored?** Nowhere in code or frontend. EC2 and Lambda receive permission through IAM roles.

**Why use presigned URLs?** They grant temporary attachment access without exposing a private S3 bucket or AWS credentials.

**What happens if the Lambda runs more than once?** It finds the same records at most, but conditional updates cause later invocations to skip already changed statuses.
