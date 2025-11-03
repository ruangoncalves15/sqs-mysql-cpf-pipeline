import { Readable } from 'stream';
import { parse } from 'csv-parse';
import { createReadStream } from 'fs';

export interface CsvRow {
  [key: string]: string;
}

export interface CsvChunk {
  rows: string[][];
  startOffset: number;
  endOffset: number;
  lineStart: number;
  lineEnd: number;
}

/**
 * Stream CSV in chunks with offset tracking
 */
export class CsvStreamReader {
  private stream: Readable;
  private parser: any;
  private buffer: string[] = [];
  private currentOffset = 0;
  private currentLine = 0;
  
  constructor(
    input: Readable | string,
    private batchSize: number = 1000
  ) {
    if (typeof input === 'string') {
      this.stream = createReadStream(input);
    } else {
      this.stream = input;
    }
    
    this.parser = this.stream.pipe(
      parse({
        delimiter: ',',
        relaxColumnCount: true,
        skipEmptyLines: true,
        trim: true,
      })
    );
  }
  
  /**
   * Read next chunk of rows
   */
  async readChunk(): Promise<CsvChunk | null> {
    return new Promise((resolve, reject) => {
      const rows: string[][] = [];
      let chunkStartOffset = this.currentOffset;
      let chunkLineStart = this.currentLine;
      let lineCount = 0;
      
      const onData = (row: string[]) => {
        this.buffer.push(JSON.stringify(row));
        lineCount++;
        this.currentLine++;
        
        if (this.buffer.length >= this.batchSize) {
          this.parser.removeListener('data', onData);
          this.parser.removeListener('end', onEnd);
          this.parser.removeListener('error', onError);
          
          const chunk = {
            rows: this.buffer.map(r => JSON.parse(r)),
            startOffset: chunkStartOffset,
            endOffset: this.currentOffset,
            lineStart: chunkLineStart,
            lineEnd: this.currentLine - 1,
          };
          
          this.buffer = [];
          resolve(chunk);
        }
      };
      
      const onEnd = () => {
        this.parser.removeListener('data', onData);
        this.parser.removeListener('end', onEnd);
        this.parser.removeListener('error', onError);
        
        if (this.buffer.length > 0) {
          resolve({
            rows: this.buffer.map(r => JSON.parse(r)),
            startOffset: chunkStartOffset,
            endOffset: this.currentOffset,
            lineStart: chunkLineStart,
            lineEnd: this.currentLine - 1,
          });
        } else {
          resolve(null);
        }
      };
      
      const onError = (err: Error) => {
        this.parser.removeListener('data', onData);
        this.parser.removeListener('end', onEnd);
        this.parser.removeListener('error', onError);
        reject(err);
      };
      
      this.parser.on('data', onData);
      this.parser.on('end', onEnd);
      this.parser.on('error', onError);
    });
  }
  
  /**
   * Stream all chunks
   */
  async *streamChunks(): AsyncGenerator<CsvChunk, void, unknown> {
    let chunk: CsvChunk | null;
    
    while ((chunk = await this.readChunk()) !== null) {
      yield chunk;
    }
  }
  
  /**
   * Close the stream
   */
  destroy(): void {
    this.parser.destroy();
    this.stream.destroy();
  }
}

/**
 * Simple CSV line counter
 */
export async function countCsvLines(stream: Readable): Promise<number> {
  let count = 0;
  
  for await (const _ of stream) {
    count++;
  }
  
  return count;
}

