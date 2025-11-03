import express from 'express';
import multer from 'multer';
import { FileRepository } from '../../repositories/file.repository.js';
import { PartitionerService } from '../partitioner.service.js';
import { PublisherService } from '../publisher.service.js';
import { S3Service } from '../s3.service.js';
import { calculateHash } from '../../utils/hash.js';
import { config } from '../../config/index.js';
import { logger, createChildLogger } from '../../utils/logger.js';
import { FileOrigin } from '../../types/index.js';
import type { Request, Response, NextFunction } from 'express';

const fileRepo = new FileRepository();
const partitioner = new PartitionerService();
const publisher = new PublisherService();
const s3Service = new S3Service();

const app = express();

// Middleware
app.use(express.json());

// Configure multer
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 100 * 1024 * 1024, // 100MB
  },
});

/**
 * Error handler middleware
 */
app.use((err: Error, req: Request, res: Response, next: NextFunction) => {
  logger.error({ err }, 'Express error');
  res.status(500).json({ error: 'Internal server error' });
});

/**
 * Health check endpoint
 */
app.get('/health', (req: Request, res: Response) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

/**
 * Upload and process CSV file
 */
app.post('/ingest/file', upload.single('file'), async (req: Request, res: Response) => {
  const log = createChildLogger({ endpoint: '/ingest/file' });
  
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No file uploaded' });
    }
    
    const file = req.file;
    const filename = file.originalname || 'unknown.csv';
    log.info({ filename }, 'Receiving file upload');
    
    // Calculate file hash
    const fileHash = calculateHash(file.buffer);
    
    // Upload to S3
    const timestamp = Date.now();
    const s3Key = `raw/${timestamp}/${filename}`;
    const s3Uri = await s3Service.uploadFile(s3Key, file.buffer, file.mimetype || 'text/csv');
    
    log.info({ s3Uri, hash: fileHash }, 'File uploaded to S3');
    
    // Create file record
    const fileRecord = await fileRepo.create({
      source_uri: s3Uri,
      origin: FileOrigin.API,
      hash: fileHash,
      s3_bucket: config.s3.bucket,
      s3_key: s3Key,
      metadata: {
        filename,
        contentType: file.mimetype,
        size: file.buffer.length,
      },
    });
    
    log.info({ fileId: fileRecord.id }, 'File record created');
    
    // Partition file (async processing) - read from S3
    s3Service.getFileStream(s3Key)
      .then((stream) => {
        return partitioner.partitionFile(fileRecord.id, stream, filename);
      })
      .then(() => {
        log.info({ fileId: fileRecord.id }, 'File partitioned');
        
        // Publish batches to SQS
        return publisher.publishBatches(fileRecord.id);
      })
      .then(() => {
        log.info({ fileId: fileRecord.id }, 'Batches published');
      })
      .catch((err) => {
        log.error({ err, fileId: fileRecord.id }, 'Processing failed');
      });
    
    // Return immediately with file ID
    res.status(202).json({
      fileId: fileRecord.id,
      status: 'accepted',
      message: 'File is being processed',
    });
  } catch (err) {
    logger.error({ err }, 'File upload failed');
    res.status(500).json({ error: 'File upload failed', message: (err as Error).message });
  }
});

/**
 * Get file status
 */
app.get('/ingest/file/:fileId', async (req: Request, res: Response) => {
  const { fileId } = req.params;
  
  try {
    const file = await fileRepo.findById(fileId);
    
    if (!file) {
      return res.status(404).json({ error: 'File not found' });
    }
    
    res.json(file);
  } catch (err) {
    logger.error({ err }, 'Failed to get file status');
    res.status(500).json({ error: 'Failed to get file status' });
  }
});

/**
 * Start the server
 */
async function start() {
  try {
    const port = config.ingest.apiPort;
    app.listen(port, '0.0.0.0', () => {
      logger.info({ port }, 'Ingest API server started');
    });
  } catch (err) {
    logger.error({ err }, 'Failed to start server');
    process.exit(1);
  }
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

if (import.meta.url === `file://${process.argv[1]}`) {
  start();
}
