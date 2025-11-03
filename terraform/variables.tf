variable "aws_region" {
  description = "AWS region"
  type        = string
  default     = "us-east-1"
}

variable "environment" {
  description = "Environment name"
  type        = string
  default     = "dev"
}

variable "s3_bucket_name" {
  description = "S3 bucket name for file storage"
  type        = string
  default     = "lab-sqs-files-dev"
}

variable "sqs_visibility_timeout" {
  description = "SQS visibility timeout in seconds"
  type        = number
  default     = 300
}

variable "sqs_wait_time_seconds" {
  description = "SQS long polling wait time in seconds"
  type        = number
  default     = 20
}

variable "sqs_max_receive_count" {
  description = "SQS max receive count before DLQ"
  type        = number
  default     = 5
}

variable "db_instance_class" {
  description = "RDS instance class"
  type        = string
  default     = "db.t3.micro"
}

variable "db_name" {
  description = "Database name"
  type        = string
  default     = "labsqs"
}

variable "db_username" {
  description = "Database username"
  type        = string
  default     = "labsqs"
}

variable "db_password" {
  description = "Database password"
  type        = string
  sensitive   = true
}

variable "db_subnet_ids" {
  description = "Subnet IDs for RDS"
  type        = list(string)
  default     = []
}

variable "worker_cpu" {
  description = "Worker ECS task CPU (256, 512, 1024, etc.)"
  type        = number
  default     = 512
}

variable "worker_memory" {
  description = "Worker ECS task memory in MB"
  type        = number
  default     = 1024
}

variable "ecr_repository" {
  description = "ECR repository URL"
  type        = string
}

