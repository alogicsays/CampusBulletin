import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, QueryCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';
import { SNSClient, PublishCommand } from '@aws-sdk/client-sns';
import { createLifecycleProcessor } from './lifecycle.js';

const db = DynamoDBDocumentClient.from(new DynamoDBClient({}));
const sns = new SNSClient({});
export const handler = createLifecycleProcessor({
  db, sns, commands: { QueryCommand, UpdateCommand, PublishCommand },
  table: process.env.DYNAMODB_TABLE, topic: process.env.SNS_TOPIC_ARN
});
