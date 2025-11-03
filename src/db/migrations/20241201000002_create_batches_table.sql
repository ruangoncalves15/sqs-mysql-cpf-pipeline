-- Create batches table for orchestration, traceability, and idempotency

CREATE TABLE batches (
    id VARCHAR(36) PRIMARY KEY DEFAULT (UUID()),
    file_id VARCHAR(36) NOT NULL,
    part_number INT NOT NULL,
    range_start BIGINT NOT NULL,
    range_end BIGINT NOT NULL,
    records_count INT NOT NULL,
    status VARCHAR(50) NOT NULL DEFAULT 'queued',
    message_group_id VARCHAR(255) NOT NULL,
    message_dedup_id VARCHAR(512) NOT NULL,
    attempt_count INT NOT NULL DEFAULT 0,
    error_reason TEXT,
    output_uri TEXT,
    metrics JSON DEFAULT '{}',
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY unique_file_part (file_id, part_number),
    FOREIGN KEY (file_id) REFERENCES files(id) ON DELETE CASCADE,
    CHECK (range_start < range_end),
    CHECK (records_count > 0),
    CHECK (status IN ('queued', 'publishing', 'enqueued', 'processing', 'done', 'failed', 'deadletter'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX idx_batches_file_id ON batches(file_id);
CREATE INDEX idx_batches_status ON batches(status);
CREATE INDEX idx_batches_message_dedup_id ON batches(message_dedup_id);
CREATE INDEX idx_batches_message_group_id ON batches(message_group_id);
CREATE INDEX idx_batches_created_at ON batches(created_at);
CREATE INDEX idx_batches_status_file ON batches(file_id, status);
