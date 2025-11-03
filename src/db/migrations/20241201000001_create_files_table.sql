-- Create files table for ingestion tracking

CREATE TABLE files (
    id VARCHAR(36) PRIMARY KEY DEFAULT (UUID()),
    source_uri TEXT NOT NULL,
    origin VARCHAR(50) NOT NULL,
    status VARCHAR(50) NOT NULL DEFAULT 'received',
    total_records INT NOT NULL DEFAULT 0,
    total_batches INT NOT NULL DEFAULT 0,
    hash VARCHAR(64) NOT NULL,
    s3_bucket VARCHAR(255),
    s3_key VARCHAR(1024),
    metadata JSON DEFAULT '{}',
    error_reason TEXT,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CHECK (origin IN ('API', 'SFTP', 'S3')),
    CHECK (status IN ('received', 'splitting', 'enqueuing', 'processing', 'done', 'failed', 'done_with_issues'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX idx_files_status ON files(status);
CREATE INDEX idx_files_origin ON files(origin);
CREATE INDEX idx_files_created_at ON files(created_at);
CREATE INDEX idx_files_hash ON files(hash);
