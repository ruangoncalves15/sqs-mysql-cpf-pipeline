import { FileRepository } from '../repositories/file.repository.js';
import { BatchRepository } from '../repositories/batch.repository.js';
import { CsvStreamReader } from '../utils/csv-stream.js';
import { validateAndFilterCpfs, deduplicateCpfs } from '../utils/cpf.js';
import { calculateBatchHash } from '../utils/hash.js';
import { createChildLogger } from '../utils/logger.js';
import type { Readable } from 'stream';

export class PartitionerService {
  private fileRepo: FileRepository;
  private batchRepo: BatchRepository;
  private batchSize: number;
  
  constructor(batchSize: number = 1000) {
    this.fileRepo = new FileRepository();
    this.batchRepo = new BatchRepository();
    this.batchSize = batchSize;
  }
  
  /**
   * Partition a CSV file into batches
   */
  async partitionFile(
    fileId: string,
    csvStream: Readable,
    filename: string
  ): Promise<{ totalBatches: number; totalRecords: number }> {
    const log = createChildLogger({ fileId, filename });
    
    try {
      // Update file status to splitting
      await this.fileRepo.updateStatus(fileId, 'splitting' as any);
      
      const reader = new CsvStreamReader(csvStream, this.batchSize);
      let partNumber = 1;
      let totalRecords = 0;
      let totalBatches = 0;
      
      log.info('Starting file partitioning');
      
      for await (const chunk of reader.streamChunks()) {
        // Extract CPF column (assuming first column is CPF)
        const cpfs = chunk.rows.map(row => row[0]);
        
        // Validate and deduplicate CPFs
        const validCpfs = deduplicateCpfs(cpfs);
        const validatedCpfs = validateAndFilterCpfs(validCpfs);
        
        if (validatedCpfs.length === 0) {
          log.warn({ partNumber }, 'Chunk has no valid CPFs, skipping');
          continue;
        }
        
        // Calculate batch hash for deduplication
        const batchHash = calculateBatchHash(validatedCpfs);
        
        // Create batch record
        const batch = await this.batchRepo.create({
          file_id: fileId,
          part_number: partNumber,
          range_start: chunk.startOffset,
          range_end: chunk.endOffset,
          records_count: validatedCpfs.length,
          message_group_id: fileId, // FIFO ordering per file
          message_dedup_id: `${fileId}:${partNumber}:${batchHash}`,
        });
        
        log.info(
          {
            partNumber,
            batchId: batch.id,
            recordsCount: validatedCpfs.length,
          },
          'Batch created'
        );
        
        totalRecords += validatedCpfs.length;
        totalBatches++;
        partNumber++;
      }
      
      reader.destroy();
      
      // Update file stats
      await this.fileRepo.updateStats(fileId, {
        total_records: totalRecords,
        total_batches: totalBatches,
      });
      
      log.info(
        { totalBatches, totalRecords },
        'File partitioning completed'
      );
      
      return { totalBatches, totalRecords };
    } catch (err) {
      log.error({ err }, 'File partitioning failed');
      await this.fileRepo.updateStatus(fileId, 'failed' as any, (err as Error).message);
      throw err;
    }
  }
}

