import { z } from 'zod';

// Enums
export enum FileOrigin {
  API = 'API',
  SFTP = 'SFTP',
  S3 = 'S3',
}

export enum FileStatus {
  RECEIVED = 'received',
  SPLITTING = 'splitting',
  ENQUEUING = 'enqueuing',
  PROCESSING = 'processing',
  DONE = 'done',
  FAILED = 'failed',
  DONE_WITH_ISSUES = 'done_with_issues',
}

export enum BatchStatus {
  QUEUED = 'queued',
  PUBLISHING = 'publishing',
  ENQUEUED = 'enqueued',
  PROCESSING = 'processing',
  DONE = 'done',
  FAILED = 'failed',
  DEADLETTER = 'deadletter',
}

// Zod Schemas
export const CpfSchema = z.string()
  .regex(/^\d{11}$/, 'CPF must contain exactly 11 digits')
  .refine(validateCpf, 'Invalid CPF check digits');

// Database Models
export interface File {
  id: string;
  source_uri: string;
  origin: FileOrigin;
  status: FileStatus;
  total_records: number;
  total_batches: number;
  hash: string;
  s3_bucket?: string;
  s3_key?: string;
  metadata?: Record<string, any>;
  error_reason?: string;
  created_at: Date;
  updated_at: Date;
}

export interface Batch {
  id: string;
  file_id: string;
  part_number: number;
  range_start: number;
  range_end: number;
  records_count: number;
  status: BatchStatus;
  message_group_id: string;
  message_dedup_id: string;
  attempt_count: number;
  error_reason?: string;
  output_uri?: string;
  metrics?: Record<string, any>;
  created_at: Date;
  updated_at: Date;
}

// SQS Message Types
export interface SqsBatchMessage {
  fileId: string;
  partNumber: number;
  rangeStart: number;
  rangeEnd: number;
  s3Bucket: string;
  s3Key: string;
  attempt?: number;
}

// Processing Metrics
export interface ProcessingMetrics {
  durationMs?: number;
  throughput?: number;
  errors?: number;
  warnings?: number;
}

// Utility function for CPF validation
function validateCpf(cpf: string): boolean {
  if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) {
    return false;
  }

  let sum = 0;
  for (let i = 0; i < 9; i++) {
    sum += parseInt(cpf.charAt(i)) * (10 - i);
  }
  let digit = 11 - (sum % 11);
  if (digit >= 10) digit = 0;
  if (digit !== parseInt(cpf.charAt(9))) {
    return false;
  }

  sum = 0;
  for (let i = 0; i < 10; i++) {
    sum += parseInt(cpf.charAt(i)) * (11 - i);
  }
  digit = 11 - (sum % 11);
  if (digit >= 10) digit = 0;
  return digit === parseInt(cpf.charAt(10));
}

