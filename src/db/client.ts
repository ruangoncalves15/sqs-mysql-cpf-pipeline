import mysql from 'mysql2/promise';
import { config } from '../config/index.js';
import { logger } from '../utils/logger.js';

const pool = mysql.createPool({
  host: config.database.host,
  port: config.database.port,
  user: config.database.user,
  password: config.database.password,
  database: config.database.db,
  waitForConnections: true,
  connectionLimit: 20,
  queueLimit: 0,
  enableKeepAlive: true,
  keepAliveInitialDelay: 0,
});

pool.on('error', (err) => {
  logger.error({ err }, 'Unexpected error on idle connection');
});

// Test connection on startup
pool.query('SELECT 1')
  .then(() => {
    logger.info('Database connection established');
  })
  .catch((err) => {
    logger.error({ err }, 'Failed to connect to database');
    process.exit(1);
  });

export { pool as db, pool };

/**
 * Execute a query with automatic transaction handling
 */
export async function query<T = any>(
  text: string,
  params?: any[]
): Promise<[T[], mysql.FieldPacket[]]> {
  const start = Date.now();
  try {
    const result = await pool.execute<T>(text, params);
    const duration = Date.now() - start;
    
    logger.debug({
      query: text.substring(0, 100),
      duration,
      rows: (result[0] as T[]).length,
    }, 'Query executed');
    
    return result;
  } catch (err) {
    const duration = Date.now() - start;
    logger.error({
      err,
      query: text.substring(0, 100),
      duration,
    }, 'Query failed');
    throw err;
  }
}

/**
 * Execute queries in a transaction
 */
export async function transaction<T>(
  callback: (connection: mysql.PoolConnection) => Promise<T>
): Promise<T> {
  const connection = await pool.getConnection();
  
  try {
    await connection.beginTransaction();
    const result = await callback(connection);
    await connection.commit();
    return result;
  } catch (err) {
    await connection.rollback();
    logger.error({ err }, 'Transaction failed, rolling back');
    throw err;
  } finally {
    connection.release();
  }
}
