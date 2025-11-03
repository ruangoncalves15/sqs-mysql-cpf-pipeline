#!/bin/bash

echo "Waiting for LocalStack to be ready..."
sleep 5

echo "Initializing LocalStack services..."

# Create S3 bucket
aws --endpoint-url=http://localhost:4566 s3 mb s3://lab-sqs-files || true

# Create SQS DLQ FIFO
aws --endpoint-url=http://localhost:4566 sqs create-queue \
  --queue-name lab-sqs-dlq.fifo \
  --attributes FifoQueue=true || true

# Create SQS Main Queue FIFO with DLQ redrive policy
aws --endpoint-url=http://localhost:4566 sqs create-queue \
  --queue-name lab-sqs-batches.fifo \
  --attributes \
    FifoQueue=true,\
    ContentBasedDeduplication=false,\
    VisibilityTimeout=300,\
    ReceiveMessageWaitTimeSeconds=20 || true

# Set redrive policy (requires queue URLs)
DLQ_URL=$(aws --endpoint-url=http://localhost:4566 sqs get-queue-url --queue-name lab-sqs-dlq.fifo --query 'QueueUrl' --output text)
MAIN_QUEUE_URL=$(aws --endpoint-url=http://localhost:4566 sqs get-queue-url --queue-name lab-sqs-batches.fifo --query 'QueueUrl' --output text)

aws --endpoint-url=http://localhost:4566 sqs set-queue-attributes \
  --queue-url "$MAIN_QUEUE_URL" \
  --attributes RedrivePolicy="{\"deadLetterTargetArn\":\"arn:aws:sqs:us-east-1:000000000000:lab-sqs-dlq.fifo\",\"maxReceiveCount\":5}" || true

echo "LocalStack services initialized successfully!"
echo "DLQ URL: $DLQ_URL"
echo "Main Queue URL: $MAIN_QUEUE_URL"
