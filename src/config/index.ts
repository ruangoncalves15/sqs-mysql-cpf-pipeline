import dotenv from 'dotenv';

dotenv.config();

const requiredEnvVars = [
  'DATABASE_URL',
  'SQS_QUEUE_URL',
  'S3_BUCKET',
  'AWS_REGION',
];

for (const envVar of requiredEnvVars) {
  if (!process.env[envVar]) {
    throw new Error(`Missing required environment variable: ${envVar}`);
  }
}

export const config = {
  database: {
    url: process.env.DATABASE_URL!,
    host: process.env.MYSQL_HOST || 'localhost',
    port: parseInt(process.env.MYSQL_PORT || '3306'),
    db: process.env.MYSQL_DATABASE || 'labsqs',
    user: process.env.MYSQL_USER || 'labsqs',
    password: process.env.MYSQL_PASSWORD || 'labsqs',
  },
  
  aws: {
    region: process.env.AWS_REGION || 'us-east-1',
    accessKeyId: process.env.AWS_ACCESS_KEY_ID,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
    endpoint: process.env.AWS_ENDPOINT_URL,
  },
  
  s3: {
    bucket: process.env.S3_BUCKET!,
    region: process.env.S3_REGION || process.env.AWS_REGION || 'us-east-1',
  },
  
  sqs: {
    queueUrl: process.env.SQS_QUEUE_URL!,
    dlqUrl: process.env.SQS_DLQ_URL!,
    visibilityTimeout: parseInt(process.env.SQS_VISIBILITY_TIMEOUT || '300'),
    maxReceiveCount: parseInt(process.env.SQS_MAX_RECEIVE_COUNT || '5'),
    maxNumberOfMessages: parseInt(process.env.SQS_MAX_NUMBER_OF_MESSAGES || '10'),
    waitTimeSeconds: parseInt(process.env.SQS_WAIT_TIME_SECONDS || '20'),
  },
  
  processing: {
    batchSize: parseInt(process.env.BATCH_SIZE || '1000'),
    concurrency: parseInt(process.env.WORKER_CONCURRENCY || '5'),
    maxRetries: parseInt(process.env.MAX_RETRIES || '5'),
    processingTimeoutMs: parseInt(process.env.PROCESSING_TIMEOUT_MS || '600000'),
  },
  
  ingest: {
    apiPort: parseInt(process.env.INGEST_API_PORT || '3000'),
    sftpWatchIntervalSeconds: parseInt(process.env.SFTP_WATCH_INTERVAL_SECONDS || '60'),
    sftpSourcePath: process.env.SFTP_SOURCE_PATH || '/data/incoming',
  },
  
  output: {
    prefix: process.env.OUTPUT_PREFIX || 'processed/',
  },
  
  logger: {
    level: process.env.LOG_LEVEL || 'info',
    pretty: process.env.LOG_PRETTY === 'true',
  },
  
  xray: {
    enabled: process.env.AWS_XRAY_ENABLED === 'true',
    daemonAddress: process.env.AWS_XRAY_DAEMON_ADDRESS || '127.0.0.1:2000',
  },
} as const;

