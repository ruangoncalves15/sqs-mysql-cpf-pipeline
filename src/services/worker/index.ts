import { SQSService } from '../sqs.service.js';
import { BatchRepository } from '../../repositories/batch.repository.js';
import { FileRepository } from '../../repositories/file.repository.js';
import { S3Service } from '../s3.service.js';
import { config } from '../../config/index.js';
import { logger, createChildLogger } from '../../utils/logger.js';
import { BatchStatus, FileStatus } from '../../types/index.js';

const sqs = new SQSService();
const batchRepo = new BatchRepository();
const fileRepo = new FileRepository();
const s3Service = new S3Service();

/**
 * Process a single batch
 */
async function processBatch(messageBody: {
  fileId: string;
  partNumber: number;
  rangeStart: number;
  rangeEnd: number;
  s3Bucket: string;
  s3Key: string;
  attempt?: number;
}): Promise<void> {
  const log = createChildLogger({
    fileId: messageBody.fileId,
    partNumber: messageBody.partNumber,
  });
  
  // Find batch
  const batches = await batchRepo.findByFileId(messageBody.fileId);
  const batch = batches.find(b => b.part_number === messageBody.partNumber);
  
  if (!batch) {
    log.error('Batch not found');
    throw new Error(`Batch not found for file ${messageBody.fileId}, part ${messageBody.partNumber}`);
  }
  
  log.info({ batchId: batch.id, status: batch.status }, 'Processing batch');
  
  // Check idempotency
  if (batch.status === BatchStatus.DONE) {
    log.warn('Batch already processed (idempotency check)');
    return;
  }
  
  // Transition to processing (with optimistic locking)
  const canProcess = await batchRepo.transitionToProcessing(batch.id);
  if (!canProcess) {
    log.warn('Batch already being processed');
    return;
  }
  
  // Increment attempt count
  const attemptCount = await batchRepo.incrementAttempt(batch.id);
  log.info({ attemptCount }, 'Starting batch processing');
  
  const startTime = Date.now();
  
  try {
    // Download CSV range from S3
    const csvData = await s3Service.readRange(
      messageBody.s3Key,
      messageBody.rangeStart,
      messageBody.rangeEnd
    );
    
    // Parse CSV chunk
    const csvText = csvData.toString('utf-8');
    const lines = csvText.split('\n').filter(line => line.trim());
    
    // Extract and validate CPFs (mock processing)
    const results: Array<{ cpf: string; valid: boolean; metadata?: any }> = [];
    
    for (const line of lines) {
      const cpf = line.split(',')[0].trim();
      
      // Validate CPF (mock - you can add enrichment here)
      const valid = /^\d{11}$/.test(cpf);
      
      results.push({
        cpf,
        valid,
        metadata: {
          processedAt: new Date().toISOString(),
        },
      });
    }
    
    // Generate output
    const outputData = JSON.stringify(results, null, 2);
    const outputKey = s3Service.generateBatchKey(messageBody.fileId, messageBody.partNumber);
    const outputUri = await s3Service.uploadFile(outputKey, Buffer.from(outputData), 'application/json');
    
    const duration = Date.now() - startTime;
    const metrics = {
      durationMs: duration,
      throughput: results.length / (duration / 1000),
      recordsProcessed: results.length,
    };
    
    // Update batch with success
    await batchRepo.updateOutput(batch.id, outputUri, metrics);
    await batchRepo.updateStatus(batch.id, BatchStatus.DONE);
    
    log.info(
      { duration, throughput: metrics.throughput.toFixed(2), outputUri },
      'Batch processed successfully'
    );
    
    // Check if file is complete
    await checkFileCompletion(messageBody.fileId);
  } catch (err) {
    const duration = Date.now() - startTime;
    log.error({ err, duration }, 'Batch processing failed');
    
    // Update batch with failure
    await batchRepo.updateStatus(
      batch.id,
      BatchStatus.FAILED,
      (err as Error).message
    );
    
    // Check if we should send to DLQ
    if (attemptCount >= config.processing.maxRetries) {
      log.error({ attemptCount }, 'Max retries reached, sending to DLQ');
      await batchRepo.updateStatus(batch.id, BatchStatus.DEADLETTER);
    }
    
    throw err;
  }
}

/**
 * Check if all batches of a file are done and update file status
 */
async function checkFileCompletion(fileId: string): Promise<void> {
  const log = createChildLogger({ fileId });
  
  const stats = await fileRepo.checkFileCompletion(fileId);
  
  log.debug(stats, 'File completion stats');
  
  if (stats.done === stats.total) {
    // All batches done
    const file = await fileRepo.findById(fileId);
    if (file && file.status === FileStatus.PROCESSING) {
      await fileRepo.updateStatus(fileId, FileStatus.DONE);
      log.info('File processing completed');
    }
  } else if (stats.deadletter > 0) {
    // Some batches failed
    const file = await fileRepo.findById(fileId);
    if (file && file.status === FileStatus.PROCESSING) {
      await fileRepo.updateStatus(fileId, FileStatus.DONE_WITH_ISSUES);
      log.warn({ deadletter: stats.deadletter }, 'File processing completed with issues');
    }
  }
}

/**
 * Worker main loop
 */
async function workerLoop(): Promise<void> {
  const log = logger.child({ service: 'worker' });
  
  log.info('Worker starting');
  
  while (true && !process.env.SHUTDOWN) {
    try {
      // Receive messages from SQS
      const messages = await sqs.receiveMessages(config.sqs.maxNumberOfMessages);
      
      if (messages.length === 0) {
        log.debug('No messages received');
        await new Promise(resolve => setTimeout(resolve, 1000));
        continue;
      }
      
      log.info({ count: messages.length }, 'Messages received');
      
      // Process messages in parallel
      const processingPromises = messages.map(async (message) => {
        try {
          const messageBody = sqs.parseMessage(message);
          
          if (!messageBody) {
            log.warn('Invalid message, deleting');
            return message.ReceiptHandle;
          }
          
          await processBatch(messageBody);
          
          return message.ReceiptHandle;
        } catch (err) {
          log.error({ err }, 'Message processing failed');
          return null;
        }
      });
      
      const receiptHandles = (await Promise.all(processingPromises))
        .filter((handle): handle is string => handle !== null);
      
      // Delete successfully processed messages
      if (receiptHandles.length > 0) {
        await sqs.deleteBatch(receiptHandles);
      }
    } catch (err) {
      log.error({ err }, 'Worker loop error');
      await new Promise(resolve => setTimeout(resolve, 1000));
    }
  }
}

/**
 * Start workers with concurrency control
 */
async function startWorkers(): Promise<void> {
  const concurrency = config.processing.concurrency;
  const log = logger.child({ service: 'worker-manager', concurrency });
  
  log.info('Starting workers');
  
  const workers: Promise<void>[] = [];
  
  for (let i = 0; i < concurrency; i++) {
    workers.push(
      workerLoop().catch((err) => {
        log.error({ worker: i, err }, 'Worker failed');
      })
    );
  }
  
  await Promise.all(workers);
}

// Handle graceful shutdown
process.on('SIGTERM', async () => {
  logger.info('SIGTERM received, shutting down gracefully');
  process.exit(0);
});

process.on('SIGINT', async () => {
  logger.info('SIGINT received, shutting down gracefully');
  process.exit(0);
});

// Start workers
if (import.meta.url === `file://${process.argv[1]}`) {
  startWorkers().catch((err) => {
    logger.error({ err }, 'Failed to start workers');
    process.exit(1);
  });
}

