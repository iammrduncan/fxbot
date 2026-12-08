import { createCipheriv, createDecipheriv, randomBytes, scrypt } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { open } from "node:fs/promises";
import { pipeline as chain, Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { createGunzip, createGzip } from "node:zlib";

// The file a bot moves in (docs/_completed/phases/move-a-bot.md). Two lines in the clear: `fxbot-bot 1`, and the settings scrypt
// made its key from the owner's passphrase with. Then the rest, gzipped and locked with AES-256-GCM in segments of
// 1 MiB, as openclaw's offsite backups are, so it streams both ways in constant memory. Each segment's nonce is a random
// prefix, its number, and a flag on the last one, and the two lines are bound in, so a wrong passphrase fails at once,
// and a file cut short or changed fails where it does.
//
// Inside, entries one after another: a JSON line `{ "name" }`, then its bytes in frames, each a 4-byte length and that
// many bytes, ended by a frame of length 0. A stream of unknown length goes as it comes.

const magic = "fxbot-bot 1";
const segment = 1 << 20;
const tag = 16;
const kdf = { N: 2 ** 17, r: 8, p: 1 };
const frameMax = 4 << 20;
export const minPassphrase = 12;
const wrong = "The passphrase is wrong, or the file is damaged.";

export type Entry = { name: string; data: string | Uint8Array | AsyncIterable<Uint8Array> };
export type ReadEntry = {
  name: string;
  chunks: AsyncIterable<Buffer>;
  bytes(): Promise<Buffer>;
  json<T = unknown>(): Promise<T>;
  skip(): Promise<void>;
};

const keyOf = (passphrase: string, salt: Buffer, params: typeof kdf) =>
  new Promise<Buffer>((done, failed) =>
    scrypt(passphrase.normalize("NFC"), salt, 32, { ...params, maxmem: 256 * params.N * params.r }, (error, key) => (error ? failed(error) : done(key))),
  );
const nonceOf = (prefix: Buffer, n: number, last: boolean) => {
  const nonce = Buffer.alloc(12);
  prefix.copy(nonce, 0);
  nonce.writeUInt32BE(n, 7);
  nonce[11] = last ? 1 : 0;
  return nonce;
};

export function checkPassphrase(passphrase: unknown): asserts passphrase is string {
  if (typeof passphrase !== "string" || [...passphrase].length < minPassphrase || passphrase.length > 1024)
    throw Object.assign(new Error(`The passphrase must be at least ${minPassphrase} characters.`), { status: 400 });
}

// The entries, framed, as one stream of bytes.
async function* framed(entries: AsyncIterable<Entry>): AsyncGenerator<Buffer> {
  const frame = function* (bytes: Uint8Array) {
    for (let at = 0; at < bytes.length; at += frameMax) {
      const part = bytes.subarray(at, at + frameMax);
      const length = Buffer.alloc(4);
      length.writeUInt32BE(part.length);
      yield length;
      yield Buffer.from(part.buffer, part.byteOffset, part.length);
    }
  };
  for await (const { name, data } of entries) {
    yield Buffer.from(`${JSON.stringify({ name })}\n`);
    if (typeof data === "string") yield* frame(Buffer.from(data));
    else if (data instanceof Uint8Array) yield* frame(data);
    else for await (const chunk of data) yield* frame(chunk);
    yield Buffer.alloc(4);
  }
}

function seal(key: Buffer, prefix: Buffer, aad: Buffer) {
  let held: Buffer = Buffer.alloc(0);
  let n = 0;
  const box = (plain: Buffer, last: boolean) => {
    const cipher = createCipheriv("aes-256-gcm", key, nonceOf(prefix, n++, last)).setAAD(aad);
    return Buffer.concat([cipher.update(plain), cipher.final(), cipher.getAuthTag()]);
  };
  // A segment waits until more comes, so the last one is known at the end.
  return new Transform({
    transform(chunk: Buffer, _, done) {
      held = held.length ? Buffer.concat([held, chunk]) : chunk;
      while (held.length > segment) {
        this.push(box(held.subarray(0, segment), false));
        held = held.subarray(segment);
      }
      done();
    },
    flush(done) {
      this.push(box(held, true));
      done();
    },
  });
}

function unseal(key: Buffer, prefix: Buffer, aad: Buffer) {
  const frame = segment + tag;
  let held: Buffer = Buffer.alloc(0);
  let n = 0;
  const unbox = (box: Buffer, last: boolean) => {
    try {
      const decipher = createDecipheriv("aes-256-gcm", key, nonceOf(prefix, n++, last)).setAAD(aad);
      decipher.setAuthTag(box.subarray(box.length - tag));
      return Buffer.concat([decipher.update(box.subarray(0, box.length - tag)), decipher.final()]);
    } catch {
      throw new Error(wrong);
    }
  };
  return new Transform({
    transform(chunk: Buffer, _, done) {
      try {
        held = held.length ? Buffer.concat([held, chunk]) : chunk;
        while (held.length > frame) {
          this.push(unbox(held.subarray(0, frame), false));
          held = held.subarray(frame);
        }
        done();
      } catch (error) {
        done(error as Error);
      }
    },
    flush(done) {
      try {
        if (held.length < tag) throw new Error(wrong);
        this.push(unbox(held, true));
        done();
      } catch (error) {
        done(error as Error);
      }
    },
  });
}

// Writes the file at `path`, and answers its size in bytes.
export async function writeMove(path: string, passphrase: string, entries: AsyncIterable<Entry>) {
  checkPassphrase(passphrase);
  const salt = randomBytes(16);
  const prefix = randomBytes(7);
  const head = Buffer.from(`${magic}\n${JSON.stringify({ kdf: "scrypt", ...kdf, salt: salt.toString("base64"), nonce: prefix.toString("base64"), segment })}\n`);
  const key = await keyOf(passphrase, salt, kdf);
  const out = createWriteStream(path, { mode: 0o600 });
  out.write(head);
  let size = head.length;
  const counted = new Transform({
    transform(chunk: Buffer, _, done) {
      size += chunk.length;
      done(null, chunk);
    },
  });
  await pipeline(Readable.from(framed(entries)), createGzip({ level: 1 }), seal(key, prefix, head), counted, out);
  return size;
}

// Reads the file's two lines, and checks the passphrase opens it. Answers its entries, in order. Each entry must be read,
// or skipped, before the next; one left unread is skipped.
export async function readMove(path: string, passphrase: string) {
  if (typeof passphrase !== "string" || !passphrase) throw Object.assign(new Error("The passphrase is required."), { status: 400 });
  const handle = await open(path, "r");
  const start = Buffer.alloc(4096);
  const { bytesRead } = await handle.read(start, 0, start.length, 0).finally(() => handle.close());
  const text = start.subarray(0, bytesRead).toString("latin1");
  const first = text.indexOf("\n");
  const second = text.indexOf("\n", first + 1);
  if (text.slice(0, first) !== magic || second < 0) throw Object.assign(new Error("This isn't a file of a bot from fxbot, or it's from a newer fxbot."), { status: 400 });
  const head = start.subarray(0, second + 1);
  let params: { kdf: string; N: number; r: number; p: number; salt: string; nonce: string; segment: number };
  try {
    params = JSON.parse(text.slice(first + 1, second));
  } catch {
    throw Object.assign(new Error(wrong), { status: 400 });
  }
  const fair = (value: unknown, max: number) => Number.isInteger(value) && (value as number) > 0 && (value as number) <= max;
  if (params.kdf !== "scrypt" || !fair(params.N, 2 ** 20) || !fair(params.r, 16) || !fair(params.p, 4) || params.segment !== segment)
    throw Object.assign(new Error("This file was locked in a way this fxbot can't open."), { status: 400 });
  const key = await keyOf(passphrase, Buffer.from(params.salt, "base64"), { N: params.N, r: params.r, p: params.p });
  const prefix = Buffer.from(params.nonce, "base64");
  if (prefix.length !== 7) throw Object.assign(new Error(wrong), { status: 400 });
  // A failure in any step ends the last one, which the entries read, with its error.
  const source = chain(createReadStream(path, { start: head.length }), unseal(key, prefix, head), createGunzip(), () => {});
  return { entries: entriesOf(source), close: () => source.destroy() };
}

async function* entriesOf(source: Readable): AsyncGenerator<ReadEntry> {
  const it = source[Symbol.asyncIterator]() as AsyncIterator<Buffer>;
  let held: Buffer = Buffer.alloc(0);
  let ended = false;
  const more = async () => {
    if (ended) return false;
    const next = await it.next().catch((error: Error) => {
      throw Object.assign(new Error(error.message === wrong ? wrong : `The file is damaged: ${error.message}`), { status: 400 });
    });
    if (next.done) return !(ended = true);
    held = held.length ? Buffer.concat([held, next.value]) : next.value;
    return true;
  };
  const take = async (n: number) => {
    while (held.length < n) if (!(await more())) throw Object.assign(new Error("The file ends partway: it may not have finished copying."), { status: 400 });
    const out = held.subarray(0, n);
    held = held.subarray(n);
    return out;
  };
  for (;;) {
    let newline = held.indexOf(10);
    while (newline < 0) {
      if (!(await more())) {
        if (held.length) throw Object.assign(new Error("The file ends partway: it may not have finished copying."), { status: 400 });
        return;
      }
      newline = held.indexOf(10);
    }
    const { name } = JSON.parse(held.subarray(0, newline).toString()) as { name: string };
    held = held.subarray(newline + 1);
    let done = false;
    const next = async (): Promise<Buffer | null> => {
      if (done) return null;
      const length = (await take(4)).readUInt32BE(0);
      if (!length) return (done = true), null;
      return Buffer.from(await take(length));
    };
    // Breaking out of a loop over `chunks` doesn't end the entry: `skip` reads past the rest.
    const chunks: AsyncIterable<Buffer> = {
      [Symbol.asyncIterator]: () => ({
        next: async () => {
          const value = await next();
          return value ? { value, done: false } : { value: undefined, done: true };
        },
        return: async () => ({ value: undefined, done: true }),
      }),
    };
    const entry: ReadEntry = {
      name,
      chunks,
      async bytes() {
        const parts: Buffer[] = [];
        for (let part = await next(); part; part = await next()) parts.push(part);
        return Buffer.concat(parts);
      },
      json: async () => JSON.parse((await entry.bytes()).toString()),
      async skip() {
        while (await next());
      },
    };
    yield entry;
    await entry.skip();
  }
}
