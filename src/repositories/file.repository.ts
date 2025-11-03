import { db } from '../db/client.js';
import { File, FileOrigin, FileStatus } from '../types/index.js';

export class FileRepository {
  async create(data: {
    source_uri: string;
    origin: FileOrigin;
    hash: string;
    s3_bucket?: string;
    s3_key?: string;
    metadata?: Record<string, any>;
  }): Promise<File> {
    const query = `
      INSERT INTO files (
        source_uri, origin, hash, s3_bucket, s3_key, metadata
      ) VALUES (?, ?, ?, ?, ?, ?)
    `;
    
    const result = await db.query<File>(query, [
      data.source_uri,
      data.origin,
      data.hash,
      data.s3_bucket || null,
      data.s3_key || null,
      data.metadata ? JSON.stringify(data.metadata) : '{}',
    ]);
    
    // Get the inserted row
    const [rows] = result;
    if (rows.length === 0) {
      throw new Error('Failed to create file record');
    }
    return rows[0];
  }
  
  async findById(id: string): Promise<File | null> {
    const query = 'SELECT * FROM files WHERE id = ? LIMIT 1';
    const [rows] = await db.query<File>(query, [id]);
    return rows[0] || null;
  }
  
  async updateStatus(
    id: string,
    status: FileStatus,
    errorReason?: string
  ): Promise<void> {
    const query = `
      UPDATE files
      SET status = ?, error_reason = ?
      WHERE id = ?
    `;
    
    await db.query(query, [status, errorReason || null, id]);
  }
  
  async updateStats(id: string, stats: {
    total_records?: number;
    total_batches?: number;
  }): Promise<void> {
    const updates: string[] = [];
    const values: any[] = [];
    
    if (stats.total_records !== undefined) {
      updates.push('total_records = ?');
      values.push(stats.total_records);
    }
    
    if (stats.total_batches !== undefined) {
      updates.push('total_batches = ?');
      values.push(stats.total_batches);
    }
    
    if (updates.length === 0) return;
    
    values.push(id);
    const query = `
      UPDATE files
      SET ${updates.join(', ')}
      WHERE id = ?
    `;
    
    await db.query(query, values);
  }
  
  async findByStatus(status: FileStatus, limit: number = 100): Promise<File[]> {
    const query = 'SELECT * FROM files WHERE status = ? ORDER BY created_at ASC LIMIT ?';
    const [rows] = await db.query<File>(query, [status, limit]);
    return rows;
  }
  
  async checkFileCompletion(fileId: string): Promise<{
    total: number;
    done: number;
    failed: number;
    deadletter: number;
  }> {
    const query = `
      SELECT 
        COUNT(*) as total,
        SUM(CASE WHEN status = 'done' THEN 1 ELSE 0 END) as done,
        SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) as failed,
        SUM(CASE WHEN status = 'deadletter' THEN 1 ELSE 0 END) as deadletter
      FROM batches
      WHERE file_id = ?
    `;
    
    const [rows] = await db.query<{
      total: bigint;
      done: bigint;
      failed: bigint;
      deadletter: bigint;
    }>(query, [fileId]);
    
    const row = rows[0];
    return {
      total: Number(row.total),
      done: Number(row.done),
      failed: Number(row.failed),
      deadletter: Number(row.deadletter),
    };
  }
}
