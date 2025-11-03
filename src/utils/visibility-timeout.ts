/**
 * Calculates SQS VisibilityTimeout based on average processing time
 * Formula: average_time * safety_factor
 * 
 * @param averageProcessingTimeMs Average processing time in milliseconds
 * @param safetyFactor Safety factor (default: 2.0)
 * @returns Visibility timeout in seconds
 */
export function calculateVisibilityTimeout(
  averageProcessingTimeMs: number,
  safetyFactor: number = 2.0
): number {
  const timeoutSeconds = Math.ceil((averageProcessingTimeMs / 1000) * safetyFactor);
  
  // SQS minimum is 0, maximum is 12 hours (43200 seconds)
  return Math.max(0, Math.min(43200, timeoutSeconds));
}

/**
 * Estimates processing time based on batch size and records per second
 */
export function estimateProcessingTime(
  batchSize: number,
  recordsPerSecond: number
): number {
  return Math.ceil((batchSize / recordsPerSecond) * 1000);
}

