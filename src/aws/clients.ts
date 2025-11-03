import { S3Client, S3ClientConfig } from '@aws-sdk/client-s3';
import { SQSClient, SQSClientConfig } from '@aws-sdk/client-sqs';
import { config } from '../config/index.js';

// S3 Client Configuration
const s3Config: S3ClientConfig = {
  region: config.aws.region,
  credentials: config.aws.accessKeyId && config.aws.secretAccessKey
    ? {
        accessKeyId: config.aws.accessKeyId,
        secretAccessKey: config.aws.secretAccessKey,
      }
    : undefined,
};

if (config.aws.endpoint) {
  s3Config.endpoint = config.aws.endpoint;
  s3Config.forcePathStyle = true;
}

export const s3Client = new S3Client(s3Config);

// SQS Client Configuration
const sqsConfig: SQSClientConfig = {
  region: config.aws.region,
  credentials: config.aws.accessKeyId && config.aws.secretAccessKey
    ? {
        accessKeyId: config.aws.accessKeyId,
        secretAccessKey: config.aws.secretAccessKey,
      }
    : undefined,
};

if (config.aws.endpoint) {
  sqsConfig.endpoint = config.aws.endpoint;
}

export const sqsClient = new SQSClient(sqsConfig);

