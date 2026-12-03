import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, DeleteCommand, GetCommand, PutCommand, ScanCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';
import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { env } from '../config/env.js';

const db = DynamoDBDocumentClient.from(new DynamoDBClient({ region: env.region }));
const s3 = new S3Client({ region: env.region });
export const awsStore = {
  async list() { const r = await db.send(new ScanCommand({ TableName: env.tableName })); return (r.Items || []).sort((a,b) => b.createdAt.localeCompare(a.createdAt)); },
  async get(noticeId) { return (await db.send(new GetCommand({ TableName: env.tableName, Key: { noticeId } }))).Item; },
  async put(item) { await db.send(new PutCommand({ TableName: env.tableName, Item: item })); return item; },
  async update(noticeId, changes) { const old = await this.get(noticeId); if (!old) return null; const item = { ...old, ...changes, noticeId, updatedAt: new Date().toISOString() }; await this.put(item); return item; },
  async remove(noticeId) { await db.send(new DeleteCommand({ TableName: env.tableName, Key: { noticeId } })); return true; },
  async saveFile(file) { const fileKey = `attachments/${Date.now()}-${file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_')}`; await s3.send(new PutObjectCommand({ Bucket: env.attachmentsBucket, Key: fileKey, Body: file.buffer, ContentType: file.mimetype })); return fileKey; },
  async downloadUrl(fileKey) { return getSignedUrl(s3, new GetObjectCommand({ Bucket: env.attachmentsBucket, Key: fileKey }), { expiresIn: 900 }); }
};
