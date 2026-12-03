import 'dotenv/config';

export const env = {
  port: Number(process.env.PORT || 3000),
  storageMode: process.env.STORAGE_MODE || 'local',
  adminKey: process.env.ADMIN_API_KEY || 'local-demo-key',
  region: process.env.AWS_REGION || 'ap-south-1',
  tableName: process.env.DYNAMODB_TABLE || 'CollegeNotices',
  attachmentsBucket: process.env.S3_ATTACHMENTS_BUCKET,
  maxFileSize: Number(process.env.MAX_FILE_SIZE_BYTES || 5242880)
};
