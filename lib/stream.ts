import { ASSERT } from "./assert.ts";

export type WriteBytesFn = (data: Uint8Array) => void;

export type WriteTarget =
  | WriteBytesFn
  | { enqueue: (chunk: Uint8Array) => void };

/**
 * `ReadableStreamDefaultController.enqueue` does not buffer data in any way.
 * for use cases such as a streaming write of many small binary chunks, such as
 * differently sized integers in the case of `progress.encodeStream`, this
 * batches those many small writes into their own `ArrayBuffer` objects.
 *
 * ```ts
 * const w = new BufferedWriter(unbufferedWrite);
 * w.write(string.encodeUtf8("a null-terminated string"));
 * w.u8(0);
 * w.write(string.encodeUtf8("a second null-terminated string"));
 * w.u8(0);
 *
 * w.flush(); // don't forget to flush!
 * // `unbufferedWrite` will be called once with 57 bytes
 * ```
 */
export class BufferedWriter {
  #view: DataView<ArrayBuffer>;
  #written: number = 0;
  #flush: WriteBytesFn;
  #size: number;

  constructor(
    flush: WriteTarget,
    size: number = 8192,
  ) {
    this.#flush = typeof flush === "function"
      ? flush
      : flush.enqueue.bind(flush);
    this.#view = new DataView(new ArrayBuffer(size));
    this.#size = size;
  }

  flush() {
    const written = this.#written;
    if (written === 0) return;
    const size = this.#size;
    if (written === size) {
      // transfer
      this.#flush(new Uint8Array(this.#view.buffer));
      this.#view = new DataView(new ArrayBuffer(size));
    } else {
      // copy
      this.#flush(new Uint8Array(this.#view.buffer.slice(0, written)));
    }
    this.#written = 0;
  }

  [Symbol.dispose]() {
    this.flush();
  }

  write(bytes: Uint8Array<ArrayBuffer> | ArrayBuffer) {
    const len = bytes.byteLength;
    if (len >= this.size) {
      this.flush();
      this.#flush("buffer" in bytes ? bytes : new Uint8Array(bytes));
      return;
    }
    this.ensureUnusedCapacity(len);
    new Uint8Array(this.#view.buffer, this.#written)
      .set(bytes instanceof ArrayBuffer ? new Uint8Array(bytes) : bytes);
    this.#written += bytes.byteLength;
  }

  u8(int: number) {
    const size = 1;
    this.ensureUnusedCapacity(size);
    this.#view.setUint8(this.#written, int);
    this.#written += size;
  }

  u16(int: number) {
    const size = 2;
    this.ensureUnusedCapacity(size);
    this.#view.setUint16(this.#written, int, true);
    this.#written += size;
  }

  u32(int: number) {
    const size = 4;
    this.ensureUnusedCapacity(size);
    this.#view.setUint32(this.#written, int, true);
    this.#written += size;
  }

  u64(int: bigint) {
    const size = 8;
    this.ensureUnusedCapacity(size);
    this.#view.setBigUint64(this.#written, int, true);
    this.#written += size;
  }

  i8(int: number) {
    const size = 1;
    this.ensureUnusedCapacity(size);
    this.#view.setUint8(this.#written, int);
    this.#written += size;
  }

  i16(int: number) {
    const size = 2;
    this.ensureUnusedCapacity(size);
    this.#view.setInt16(this.#written, int, true);
    this.#written += size;
  }

  i32(int: number) {
    const size = 4;
    this.ensureUnusedCapacity(size);
    this.#view.setInt32(this.#written, int, true);
    this.#written += size;
  }

  i64(int: bigint) {
    const size = 8;
    this.ensureUnusedCapacity(size);
    this.#view.setBigInt64(this.#written, int, true);
    this.#written += size;
  }

  f16(float: number) {
    const size = 2;
    this.ensureUnusedCapacity(size);
    this.#view.setFloat16(this.#written, float, true);
    this.#written += size;
  }

  f32(float: number) {
    const size = 4;
    this.ensureUnusedCapacity(size);
    this.#view.setFloat32(this.#written, float, true);
    this.#written += size;
  }

  f64(float: number) {
    const size = 8;
    this.ensureUnusedCapacity(size);
    this.#view.setFloat64(this.#written, float, true);
    this.#written += size;
  }

  get written(): number {
    return this.#written;
  }
  get size(): number {
    return this.#size;
  }

  ensureUnusedCapacity(extra: number) {
    const size = this.size;
    const written = this.#written;
    if (written + extra > size) {
      if (extra > size) {
        this.resize(extra);
      } else {
        this.flush();
      }
    }
  }

  resize(newCapacity: number) {
    newCapacity = Math.round(newCapacity);
    const written = this.#written;
    if (written > 0) {
      // transfer
      this.#flush(new Uint8Array(this.#view.buffer, 0, written));
    }
    this.#size = newCapacity;
    this.#view = new DataView(new ArrayBuffer(newCapacity));
  }
}

/**
 * A reader for `ReadableStream` which allows reading exact chunks of bytes at
 * a time, buffering the unconsumed bytes.
 */
export class BufferedReader implements Disposable {
  reader: ReadableStreamDefaultReader<Uint8Array> | null;
  total = 0;
  buffer: Uint8Array[] = [];

  constructor(public readable: ReadableStream<Uint8Array>) {
    this.reader = readable.getReader();
  }

  /** Releasing will discard the bytes remaining in the buffer. */
  releaseLock() {
    unwrap(this.reader, "reader disposed").releaseLock();
    this.reader = null;
  }

  /** Read up to a maximum number of bytes */
  async read(size: number) {
    if (size <= 0) return new Uint8Array(0);
    const reader = unwrap(this.reader, "reader disposed");
    const { buffer } = this;
    while (this.total < size) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer.push(value);
      this.total += value.byteLength;
    }
    if (buffer.length === 1) {
      const first = unwrap(buffer[0]);
      if (first.byteLength >= size) {
        buffer[0] = first.subarray(size);
        this.total -= size;
        return first.subarray(0, size);
      } else {
        buffer.length = 0;
        this.total = 0;
        return first;
      }
    } else {
      const joined = new Uint8Array(Math.min(size, this.total));
      let i = 0;
      let chunk: Uint8Array | undefined;
      let len = 0;
      do {
        chunk = buffer.shift();
        if (chunk) {
          const { byteLength } = chunk;
          len = Math.min(byteLength, size);
          joined.set(len === byteLength ? chunk : chunk.subarray(0, len), i);
          i += len;
          size -= len;
        } else break;
      } while (size > 0);
      if (chunk && chunk.byteLength > len) {
        buffer.unshift(chunk.subarray(len));
      }
      this.total -= joined.byteLength;
      return joined;
    }
  }

  async readExactOrThrow<T = Uint8Array>(
    exactBytes: number,
    Class?:
      | typeof Uint8Array
      | (new (a: ArrayBuffer, offset: number, len: number) => T),
  ): Promise<T> {
    const result = await this.read(exactBytes);
    if (result.byteLength !== exactBytes) {
      this.buffer.unshift(result);
      throw new Error(
        `Expected ${exactBytes} more bytes in the stream, but there only are ${result.byteLength}`,
      );
    }
    if (Class && Class !== Uint8Array) {
      return new Class(
        result.buffer as ArrayBuffer,
        result.byteOffset,
        result.byteLength,
      ) as T;
    }
    return result as T;
  }

  [Symbol.dispose]() {
    return this.releaseLock();
  }
}

/** Easily create a readable stream with a writer */
export function bufferedReadableStream(): [
  ReadableStream,
  ReadableStreamDefaultController<Uint8Array>,
  BufferedWriter,
] {
  let unbuffered: ReadableStreamDefaultController<Uint8Array> | null = null;
  const reader = new ReadableStream<Uint8Array>({
    start: (controller) => unbuffered = controller,
  });
  ASSERT(unbuffered);
  return [reader, unbuffered, new BufferedWriter(unbuffered)];
}
