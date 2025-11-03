import { BatchRepository } from '../repositories/batch.repository.js';
import { FileRepository } from '../repositories/file.repository.js';
import { SQSService } from './sqs.service.js';
import { createChildLogger } from '../utils/logger.js';
import { BatchStatus, FileStatus } from '../types/index.js';

export class PublisherService {
  private batchRepo: BatchRepository;
  private fileRepo: FileRepository;
  private sqs: SQSService;
  
  constructor() {
    this.batchRepo = new BatchRepository();
    this.fileRepo = new FileRepository();
    this.sqs = new SQSService();
  }
  
  /**
   * Publish all batches of a file to SQS FIFO
   */
  async publishBatches(fileId: string): Promise<void> {
    const log = createChildLogger({ fileId });
    
    try {
      // Update file status to enqueuing
      await this.fileRepo.updateStatus(fileId, FileStatus.ENQUEUING);
      
      // Get all batches for this file
      const batches = await this.batchRepo.findByFileId(fileId);
      
      if (batches.length === 0) {
        log.warn('No batches found for file');
        return;
      }
      
      log.info({ batchCount: batches.length }, 'Starting batch publication');
      
      // Get file info for S3 paths
      const file = await this.fileRepo.findById(fileId);
      if (!file) {
        throw new Error(`File not found: ${fileId}`);
      }
      
      // Prepare messages for SQS FIFO
      const messages = batches.map(batch => ({
        messageGroupId: batch.message_group_id,
        messageDeduplicationId: batch.message_dedup_id,
        body: {
          fileId: batch.file_id,
          partNumber: batch.part_number,
          rangeStart: batch.range_start,
          rangeEnd: batch.range_end,
          s3Bucket: file.s3_bucket || '',
          s3Key: file.s3_key || '',
          attempt: 0,
        },
      }));
      
      // Publish in batches (SQS allows max 10 messages per batch)
      const batchSize = 10;
      for (let i = 0; i < messages.length; i += batchSize) {
        const batchMessages = messages.slice(i, i + batchSize);
        
        // Update batch status to publishing
        for (const msg of batchMessages) {
          const batch = batches.find(b => b.part_number === msg.body.partNumber);
          if (batch) {
            await this.batchRepo.updateStatus(batch.id, BatchStatus.PUBLISHING);
          }
        }
        
        // Send to SQS
        await this.sqs.sendBatch(batchMessages);
        
        // Update batch status to enqueued
        for (const msg of batchMessages) {
          const batch = batches.find(b => b.part_number === msg.body.partNumber);
          if (batch) {
            await this.batchRepo.updateStatus(batch.id, BatchStatus.ENQUEUED);
          }
        }
        
        log.debug(
          { published: batchMessages.length, total: messages.length },
          'Batch published'
        );
      }
      
      // Update file status to processing
      await this.fileRepo.updateStatus(fileId, FileStatus.PROCESSING);
      
      log.info({ totalMessages: messages.length }, 'All batches published to SQS');
    } catch (err) {
      log.error({ err }, 'Failed to publish batches');
      await this.fileRepo.updateStatus(fileId, FileStatus.FAILED, (err as Error).message);
      throw err;
    }
  }
  
  /**
   * Publish a single batch (for retries)
   */
  async publishBatch(batchId: string): Promise<void> {
    const log = createChildLogger({ batchId });
    
    const batch = await this.batchRepo.findById(batchId);
    if (!batch) {
      throw new Error(`Batch not found: ${batchId}`);
    }
    
    const file = await this.fileRepo.findById(batch.file_id);
    if (!file) {
      throw new Error(`File not found: ${batch.file_id}`);
    }
    
    const message = {
      messageGroupId: batch.message_group_id,
      messageDeduplicationId: batch.message_dedup_id,
      body: {
        fileId: batch.file_id,
        partNumber: batch.part_number,
        rangeStart: batch.range_start,
        rangeEnd: batch.range_end,
        s3Bucket: file.s3_bucket || '',
        s3Key: file.s3_key || '',
        attempt: batch.attempt_count,
      },
    };
    
    await this.batchRepo.updateStatus(batch.id, BatchStatus.PUBLISHING);
    await this.sqs.sendBatch([message]);
    await this.batchRepo.updateStatus(batch.id, BatchStatus.ENQUEUED);
    
    log.info('Batch republished to SQS');
  }
}

