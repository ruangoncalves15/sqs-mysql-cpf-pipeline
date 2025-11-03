import {
  SendMessageBatchCommand,
  ReceiveMessageCommand,
  DeleteMessageBatchCommand,
  Message,
} from '@aws-sdk/client-sqs';
import { sqsClient } from '../aws/clients.js';
import { config } from '../config/index.js';
import { logger } from '../utils/logger.js';
import { SqsBatchMessage } from '../types/index.js';

export class SQSService {
  private queueUrl: string;
  
  constructor() {
    this.queueUrl = config.sqs.queueUrl;
  }
  
  /**
   * Send a batch of messages to SQS FIFO
   */
  async sendBatch(
    messages: Array<{
      messageGroupId: string;
      messageDeduplicationId: string;
      body: SqsBatchMessage;
    }>
  ): Promise<void> {
    const entries = messages.map((msg, index) => ({
      Id: `${index}`,
      MessageBody: JSON.stringify(msg.body),
      MessageGroupId: msg.messageGroupId,
      MessageDeduplicationId: msg.messageDeduplicationId,
    }));
    
    try {
      const command = new SendMessageBatchCommand({
        QueueUrl: this.queueUrl,
        Entries: entries,
      });
      
      const response = await sqsClient.send(command);
      
      if (response.Failed && response.Failed.length > 0) {
        logger.error(
          { failed: response.Failed },
          'Some messages failed to send'
        );
        throw new Error(`Failed to send ${response.Failed.length} messages`);
      }
      
      logger.info(
        { sent: messages.length },
        'Batch sent to SQS FIFO'
      );
    } catch (err) {
      logger.error({ err, count: messages.length }, 'Failed to send batch to SQS');
      throw err;
    }
  }
  
  /**
   * Receive messages from SQS FIFO
   */
  async receiveMessages(maxMessages: number = config.sqs.maxNumberOfMessages): Promise<Message[]> {
    try {
      const command = new ReceiveMessageCommand({
        QueueUrl: this.queueUrl,
        MaxNumberOfMessages: maxMessages,
        WaitTimeSeconds: config.sqs.waitTimeSeconds,
        MessageAttributeNames: ['All'],
      });
      
      const response = await sqsClient.send(command);
      
      return response.Messages || [];
    } catch (err) {
      logger.error({ err }, 'Failed to receive messages from SQS');
      throw err;
    }
  }
  
  /**
   * Delete messages from SQS (ack after processing)
   */
  async deleteBatch(receiptHandles: string[]): Promise<void> {
    if (receiptHandles.length === 0) return;
    
    const entries = receiptHandles.map((handle, index) => ({
      Id: `${index}`,
      ReceiptHandle: handle,
    }));
    
    try {
      const command = new DeleteMessageBatchCommand({
        QueueUrl: this.queueUrl,
        Entries: entries,
      });
      
      const response = await sqsClient.send(command);
      
      if (response.Failed && response.Failed.length > 0) {
        logger.error(
          { failed: response.Failed },
          'Some messages failed to delete'
        );
      }
      
      logger.debug({ deleted: receiptHandles.length }, 'Messages deleted from SQS');
    } catch (err) {
      logger.error({ err }, 'Failed to delete messages from SQS');
      throw err;
    }
  }
  
  /**
   * Parse message body
   */
  parseMessage(message: Message): SqsBatchMessage | null {
    try {
      if (!message.Body) {
        logger.warn('Empty message body');
        return null;
      }
      
      return JSON.parse(message.Body) as SqsBatchMessage;
    } catch (err) {
      logger.error({ err, body: message.Body }, 'Failed to parse message');
      return null;
    }
  }
  
  /**
   * Get approximate number of messages in queue
   */
  async getQueueAttributes(): Promise<{
    approximateNumberOfMessages: number;
    approximateNumberOfMessagesNotVisible: number;
  }> {
    try {
      const command = new ReceiveMessageCommand({
        QueueUrl: this.queueUrl,
        AttributeNames: ['ApproximateNumberOfMessages', 'ApproximateNumberOfMessagesNotVisible'],
        MaxNumberOfMessages: 0,
      });
      
      const response = await sqsClient.send(command);
      
      return {
        approximateNumberOfMessages: parseInt(
          response.Attributes?.ApproximateNumberOfMessages || '0'
        ),
        approximateNumberOfMessagesNotVisible: parseInt(
          response.Attributes?.ApproximateNumberOfMessagesNotVisible || '0'
        ),
      };
    } catch (err) {
      logger.error({ err }, 'Failed to get queue attributes');
      return {
        approximateNumberOfMessages: 0,
        approximateNumberOfMessagesNotVisible: 0,
      };
    }
  }
}

