import pino from 'pino';
import { config } from '../config/index.js';

const transport = config.logger.pretty
  ? {
      target: 'pino-pretty',
      options: {
        colorize: true,
        translateTime: 'HH:MM:ss Z',
        ignore: 'pid,hostname',
      },
    }
  : undefined;

export const logger = pino({
  level: config.logger.level,
  transport,
  base: {
    service: 'lab-sqs',
  },
});

export interface LogContext {
  fileId?: string;
  partNumber?: number;
  batchId?: string;
  traceId?: string;
  [key: string]: any;
}

export function createChildLogger(context: LogContext) {
  return logger.child(context);
}

