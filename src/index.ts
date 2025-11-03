#!/usr/bin/env node

/**
 * Lab SQS - Pipeline de processamento de grandes lotes de CPFs
 * 
 * Este é o arquivo principal de entrada do sistema.
 * Use os scripts específicos para iniciar cada serviço:
 * 
 * - npm run dev:ingest - Inicia o serviço de ingestão (API)
 * - npm run dev:worker - Inicia os workers de processamento
 */

import { logger } from './utils/logger.js';

logger.info('Lab SQS - Starting...');
logger.info('Use npm run dev:ingest or npm run dev:worker to start specific services');

// Placeholder for now
process.exit(0);

