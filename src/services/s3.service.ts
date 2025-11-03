import {
  GetObjectCommand,
  PutObjectCommand,
  HeadObjectCommand,
} from '@aws-sdk/client-s3';
import { s3Client } from '../aws/clients.js';
import { config } from '../config/index.js';
import { logger } from '../utils/logger.js';
import type { Readable } from 'stream';

export class S3Service {
  private bucket: string;
  
  constructor() {
    this.bucket = config.s3.bucket;
  }
  
  /**
   * Upload a file to S3
   */
  async uploadFile(key: string, body: Buffer | Readable, contentType?: string): Promise<string> {
    const command = new PutObjectCommand({
      Bucket: this.bucket,
      Key: key,
      Body: body,
      ContentType: contentType,
    });
    
    await s3Client.send(command);
    
    logger.info({ bucket: this.bucket, key }, 'File uploaded to S3');
    
    return `s3://${this.bucket}/${key}`;
  }
  
  /**
   * Download a file from S3
   */
  async downloadFile(key: string): Promise<Buffer> {
    const command = new GetObjectCommand({
      Bucket: this.bucket,
      Key: key,
    });
    
    const response = await s3Client.send(command);
    
    if (!response.Body) {
      throw new Error(`Empty body for key: ${key}`);
    }
    
    const chunks: Uint8Array[] = [];
    const stream = response.Body as Readable;
    
    for await (const chunk of stream) {
      chunks.push(chunk);
    }
    
    return Buffer.concat(chunks);
  }
  
  /**
   * Get a readable stream from S3
   */
  async getFileStream(key: string): Promise<Readable> {
    const command = new GetObjectCommand({
      Bucket: this.bucket,
      Key: key,
    });
    
    const response = await s3Client.send(command);
    
    if (!response.Body) {
      throw new Error(`Empty body for key: ${key}`);
    }
    
    return response.Body as Readable;
  }
  
  /**
   * Get file metadata
   */
  async getFileMetadata(key: string): Promise<{
    size: number;
    contentType?: string;
    lastModified?: Date;
  }> {
    const command = new HeadObjectCommand({
      Bucket: this.bucket,
      Key: key,
    });
    
    const response = await s3Client.send(command);
    
    return {
      size: response.ContentLength || 0,
      contentType: response.ContentType,
      lastModified: response.LastModified,
    };
  }
  
  /**
   * Generate S3 key for batches
   */
  generateBatchKey(fileId: string, partNumber: number): string {
    return `${config.output.prefix}${fileId}/batch-${partNumber}.json`;
  }
  
  /**
   * Read a range of bytes from S3
   */
  async readRange(key: string, start: number, end: number): Promise<Buffer> {
    const command = new GetObjectCommand({
      Bucket: this.bucket,
      Key: key,
      Range: `bytes=${start}-${end}`,
    });
    
    const response = await s3Client.send(command);
    
    if (!response.Body) {
      throw new Error(`Empty body for range ${start}-${end} of key: ${key}`);
    }
    
    const chunks: Uint8Array[] = [];
    const stream = response.Body as Readable;
    
    for await (const chunk of stream) {
      chunks.push(chunk);
    }
    
    return Buffer.concat(chunks);
  }
}

