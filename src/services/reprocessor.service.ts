import { BatchRepository } from '../repositories/batch.repository.js';
import { PublisherService } from './publisher.service.js';
import { logger, createChildLogger } from '../utils/logger.js';
import { BatchStatus } from '../types/index.js';

export class ReprocessorService {
  private batchRepo: BatchRepository;
  private publisher: PublisherService;
  
  constructor() {
    this.batchRepo = new BatchRepository();
    this.publisher = new PublisherService();
  }
  
  /**
   * Reprocess failed batches
   */
  async reprocessFailedBatch(batchId: string): Promise<void> {
    const log = createChildLogger({ batchId });
    
    const batch = await this.batchRepo.findById(batchId);
    
    if (!batch) {
      throw new Error(`Batch not found: ${batchId}`);
    }
    
    if (batch.status === BatchStatus.DONE) {
      log.warn('Batch already completed');
      return;
    }
    
    log.info('Reprocessing failed batch');
    
    // Reset batch status
    await this.batchRepo.updateStatus(batch.id, BatchStatus.QUEUED);
    
    // Publish to SQS
    await this.publisher.publishBatch(batch.id);
    
    log.info('Batch republished');
  }
  
  /**
   * Reprocess all deadletter batches from DLQ
   */
  async reprocessDeadletter(): Promise<void> {
    const log = logger.child({ service: 'reprocessor' });
    
    log.info('Starting deadletter reprocessing');
    
    // Get all deadletter batches
    const deadletterBatches = await this.batchRepo.findByStatus(BatchStatus.DEADLETTER);
    
    log.info({ count: deadletterBatches.length }, 'Found deadletter batches');
    
    for (const batch of deadletterBatches) {
      try {
        await this.reprocessFailedBatch(batch.id);
      } catch (err) {
        log.error({ err, batchId: batch.id }, 'Failed to reprocess batch');
      }
    }
    
    log.info('Deadletter reprocessing completed');
  }
  
  /**
   * List batches by status
   */
  async listBatchesByStatus(status: BatchStatus, limit: number = 100): Promise<void> {
    const batches = await this.batchRepo.findByStatus(status, limit);
    
    logger.info(
      {
        status,
        count: batches.length,
        batches: batches.map(b => ({
          id: b.id,
          fileId: b.file_id,
          partNumber: b.part_number,
          attemptCount: b.attempt_count,
          error: b.error_reason,
        })),
      },
      'Batches by status'
    );
  }
}

