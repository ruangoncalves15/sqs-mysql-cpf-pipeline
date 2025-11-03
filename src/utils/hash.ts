import { createHash } from 'crypto';

/**
 * Calculates SHA-256 hash of a string or buffer
 */
export function calculateHash(data: string | Buffer): string {
  return createHash('sha256').update(data).digest('hex');
}

/**
 * Calculates hash of an array of strings
 */
export function calculateBatchHash(items: string[]): string {
  return calculateHash(items.sort().join('\n'));
}

