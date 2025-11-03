import { db, pool } from '../db/client.js';
import { Batch, BatchStatus } from '../types/index.js';

export class BatchRepository {
  async create(data: {
    file_id: string;
    part_number: number;
    range_start: number;
    range_end: number;
    records_count: number;
    message_group_id: string;
    message_dedup_id: string;
  }): Promise<Batch> {
    const query = `
      INSERT INTO batches (
        file_id, part_number, range_start, range_end, records_count,
        message_group_id, message_dedup_id
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
    `;
    
    const [rows] = await db.query<Batch>(query, [
      data.file_id,
      data.part_number,
      data.range_start,
      data.range_end,
      data.records_count,
      data.message_group_id,
      data.message_dedup_id,
    ]);
    
    if (rows.length === 0) {
      throw new Error('Failed to create batch record');
    }
    return rows[0];
  }
  
  async findById(id: string): Promise<Batch | null> {
    const query = 'SELECT * FROM batches WHERE id = ? LIMIT 1';
    const [rows] = await db.query<Batch>(query, [id]);
    return rows[0] || null;
  }
  
  async findByFileId(fileId: string): Promise<Batch[]> {
    const query = 'SELECT * FROM batches WHERE file_id = ? ORDER BY part_number';
    const [rows] = await db.query<Batch>(query, [fileId]);
    return rows;
  }
  
  async updateStatus(
    id: string,
    status: BatchStatus,
    errorReason?: string
  ): Promise<void> {
    const query = `
      UPDATE batches
      SET status = ?, error_reason = ?
      WHERE id = ?
    `;
    
    await db.query(query, [status, errorReason || null, id]);
  }
  
  async incrementAttempt(id: string): Promise<number> {
    const query = `
      UPDATE batches
      SET attempt_count = attempt_count + 1
      WHERE id = ?
    `;
    
    await db.query(query, [id]);
    
    // Get updated count
    const [rows] = await db.query<{ attempt_count: number }>(
      'SELECT attempt_count FROM batches WHERE id = ? LIMIT 1',
      [id]
    );
    
    return rows[0]?.attempt_count || 0;
  }
  
  async updateOutput(id: string, outputUri: string, metrics?: Record<string, any>): Promise<void> {
    const query = `
      UPDATE batches
      SET output_uri = ?, metrics = ?
      WHERE id = ?
    `;
    
    await db.query(query, [
      outputUri,
      metrics ? JSON.stringify(metrics) : null,
      id,
    ]);
  }
  
  async transitionToProcessing(
    id: string,
    expectedStatus: BatchStatus = BatchStatus.ENQUEUED
  ): Promise<boolean> {
    const connection = await pool.getConnection();
    
    try {
      await connection.beginTransaction();
      
      const [result] = await connection.execute(
        'UPDATE batches SET status = ? WHERE id = ? AND status = ?',
        [BatchStatus.PROCESSING, id, expectedStatus]
      );
      
      const affectedRows = (result as any).affectedRows;
      await connection.commit();
      
      return affectedRows > 0;
    } catch (err) {
      await connection.rollback();
      throw err;
    } finally {
      connection.release();
    }
  }
  
  async findByStatus(status: BatchStatus, limit: number = 100): Promise<Batch[]> {
    const query = 'SELECT * FROM batches WHERE status = ? ORDER BY created_at ASC LIMIT ?';
    const [rows] = await db.query<Batch>(query, [status, limit]);
    return rows;
  }
}
