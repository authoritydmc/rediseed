import net from "node:net";
import tls from "node:tls";

/**
 * Minimal zero-dependency RESP2 Redis client covering exactly the command
 * surface rediseed uses (strings, sets, lists, hashes, zsets, pipelines,
 * AUTH/SELECT, TLS via rediss://). No auto-reconnect: a dropped connection
 * rejects pending commands loudly instead of retrying silently, which is
 * the right behaviour for a short-lived batch seeding/inspection CLI.
 */
export interface RespConnectionOptions {
  host?: string;
  port?: number;
  username?: string;
  password?: string;
  db?: number;
  tls?: boolean;
}

type Callback = { resolve: (v: any) => void; reject: (e: any) => void };

interface ParsedReply {
  value?: any;
  error?: Error;
  consumed: number;
}

function parseReply(buf: Buffer): ParsedReply | null {
  if (buf.length === 0) return null;
  const lineEnd = buf.indexOf("\r\n");
  if (lineEnd === -1) return null;
  const type = String.fromCharCode(buf[0]);
  const line = buf.subarray(1, lineEnd).toString("utf8");
  switch (type) {
    case "+":
      return { value: line, consumed: lineEnd + 2 };
    case "-": {
      const err = new Error(line);
      err.name = "ReplyError";
      return { error: err, consumed: lineEnd + 2 };
    }
    case ":":
      return { value: parseInt(line, 10), consumed: lineEnd + 2 };
    case "$": {
      const len = parseInt(line, 10);
      if (len === -1) return { value: null, consumed: lineEnd + 2 };
      const start = lineEnd + 2;
      if (buf.length < start + len + 2) return null;
      return { value: buf.subarray(start, start + len).toString("utf8"), consumed: start + len + 2 };
    }
    case "*": {
      const count = parseInt(line, 10);
      if (count === -1) return { value: null, consumed: lineEnd + 2 };
      let offset = lineEnd + 2;
      const arr: any[] = [];
      for (let i = 0; i < count; i++) {
        const sub = parseReply(buf.subarray(offset));
        if (!sub) return null;
        arr.push(sub.error ? sub.error : sub.value);
        offset += sub.consumed;
      }
      return { value: arr, consumed: offset };
    }
    default:
      return { error: new Error(`Protocol error: unexpected byte '${type}'`), consumed: buf.length };
  }
}

function encodeCommand(args: Array<string | number>): Buffer {
  let out = `*${args.length}\r\n`;
  for (const a of args) {
    const s = String(a);
    out += `$${Buffer.byteLength(s)}\r\n${s}\r\n`;
  }
  return Buffer.from(out, "utf8");
}

export class RespPipeline {
  private commands: Array<Array<string | number>> = [];
  constructor(private client: RespRedis) {}

  sadd(key: string, ...members: string[]): this { this.commands.push(["SADD", key, ...members]); return this; }
  rpush(key: string, ...values: string[]): this { this.commands.push(["RPUSH", key, ...values]); return this; }
  set(key: string, value: string, ...extra: Array<string | number>): this { this.commands.push(["SET", key, value, ...extra]); return this; }
  hset(key: string, obj: Record<string, string>): this {
    const flat: string[] = [];
    for (const [k, v] of Object.entries(obj)) flat.push(k, v);
    this.commands.push(["HSET", key, ...flat]);
    return this;
  }
  expire(key: string, seconds: number): this { this.commands.push(["EXPIRE", key, seconds]); return this; }
  zadd(key: string, score: number, member: string): this { this.commands.push(["ZADD", key, score, member]); return this; }
  del(key: string): this { this.commands.push(["DEL", key]); return this; }

  async exec(): Promise<Array<[Error | null, any]>> {
    return this.client.execPipeline(this.commands);
  }
}

export class RespRedis {
  private opts: Required<Omit<RespConnectionOptions, "username" | "password">> & RespConnectionOptions;
  private socket: net.Socket | tls.TLSSocket | undefined;
  private buffer = Buffer.alloc(0);
  private queue: Callback[] = [];
  private closed = false;
  private failed = false;
  private readyResolve!: () => void;
  private readyReject!: (e: any) => void;
  readonly ready: Promise<void>;

  constructor(options: RespConnectionOptions = {}) {
    this.opts = {
      host: options.host || "127.0.0.1",
      port: options.port || 6379,
      db: options.db || 0,
      tls: !!options.tls,
      username: options.username,
      password: options.password,
    };
    this.ready = new Promise<void>((resolve, reject) => {
      this.readyResolve = resolve;
      this.readyReject = reject;
    });
    // Prevent unhandled-rejection crashes when callers never await `ready`
    // but surface errors through individual commands instead.
    this.ready.catch(() => {});
    this.connect();
  }

  private connect(): void {
    const { host, port, tls: useTls } = this.opts;
    const socket: net.Socket | tls.TLSSocket = useTls
      ? tls.connect({ host, port, servername: host })
      : net.createConnection({ host, port });
    this.socket = socket;
    let handshakeDone = false;
    const onConnect = async (): Promise<void> => {
      if (handshakeDone) return;
      handshakeDone = true;
      try {
        if (this.opts.password) {
          if (this.opts.username && this.opts.username !== "default") {
            await this.rawCommand("AUTH", this.opts.username, this.opts.password);
          } else {
            await this.rawCommand("AUTH", this.opts.password);
          }
        }
        if (this.opts.db) {
          await this.rawCommand("SELECT", this.opts.db);
        }
        await this.rawCommand("PING");
        this.readyResolve();
      } catch (err) {
        this.fail(err);
        socket.destroy();
      }
    };
    socket.once(useTls ? "secureConnect" : "connect", onConnect);
    socket.on("data", (chunk: Buffer) => {
      this.buffer = Buffer.concat([this.buffer, chunk]);
      this.drain();
    });
    socket.on("error", (err) => this.fail(err));
    socket.on("close", () => {
      if (!this.closed) this.fail(new Error("Redis connection closed"));
    });
  }

  private fail(err: any): void {
    if (this.failed) return;
    this.failed = true;
    this.readyReject(err);
    const pending = this.queue.splice(0);
    for (const cb of pending) cb.reject(err);
  }

  private drain(): void {
    for (;;) {
      const parsed = parseReply(this.buffer);
      if (!parsed) return;
      this.buffer = this.buffer.subarray(parsed.consumed);
      const cb = this.queue.shift();
      if (!cb) continue;
      if (parsed.error) cb.reject(parsed.error);
      else cb.resolve(parsed.value);
    }
  }

  private rawCommand(...args: Array<string | number>): Promise<any> {
    return new Promise((resolve, reject) => {
      if (this.closed || !this.socket) {
        reject(new Error("Redis connection is closed"));
        return;
      }
      this.queue.push({ resolve, reject });
      this.socket.write(encodeCommand(args), (err) => {
        if (err) {
          const idx = this.queue.findIndex((c) => c.resolve === resolve);
          if (idx >= 0) this.queue.splice(idx, 1);
          reject(err);
        }
      });
    });
  }

  async execPipeline(commands: Array<Array<string | number>>): Promise<Array<[Error | null, any]>> {
    await this.ready;
    if (commands.length === 0) return [];
    if (this.closed || !this.socket) throw new Error("Redis connection is closed");
    const results: Array<[Error | null, any]> = new Array(commands.length);
    let remaining = commands.length;
    return new Promise((resolve) => {
      commands.forEach((args, i) => {
        this.queue.push({
          resolve: (v) => { results[i] = [null, v]; if (--remaining === 0) resolve(results); },
          reject: (e) => { results[i] = [e instanceof Error ? e : new Error(String(e)), null]; if (--remaining === 0) resolve(results); },
        });
      });
      this.socket!.write(Buffer.concat(commands.map(encodeCommand)));
    });
  }

  pipeline(): RespPipeline {
    return new RespPipeline(this);
  }

  private async cmd(...args: Array<string | number>): Promise<any> {
    await this.ready;
    return this.rawCommand(...args);
  }

  // Command surface used by rediseed (seeder + inspector)
  async del(key: string): Promise<number> { return this.cmd("DEL", key); }
  async set(key: string, value: string, ...extra: Array<string | number>): Promise<string> { return this.cmd("SET", key, value, ...extra); }
  async get(key: string): Promise<string | null> { return this.cmd("GET", key); }
  async sadd(key: string, ...members: string[]): Promise<number> { return this.cmd("SADD", key, ...members); }
  async rpush(key: string, ...values: string[]): Promise<number> { return this.cmd("RPUSH", key, ...values); }
  async hset(key: string, obj: Record<string, string>): Promise<number> {
    const flat: string[] = [];
    for (const [k, v] of Object.entries(obj)) flat.push(k, v);
    return this.cmd("HSET", key, ...flat);
  }
  async expire(key: string, seconds: number): Promise<number> { return this.cmd("EXPIRE", key, seconds); }
  async zadd(key: string, score: number, member: string): Promise<number> { return this.cmd("ZADD", key, score, member); }
  async type(key: string): Promise<string> { return this.cmd("TYPE", key); }
  async ttl(key: string): Promise<number> { return this.cmd("TTL", key); }
  async scard(key: string): Promise<number> { return this.cmd("SCARD", key); }
  async srandmember(key: string, count?: number): Promise<string | string[] | null> {
    return count !== undefined ? this.cmd("SRANDMEMBER", key, count) : this.cmd("SRANDMEMBER", key);
  }
  async llen(key: string): Promise<number> { return this.cmd("LLEN", key); }
  async lrange(key: string, start: number, stop: number): Promise<string[]> { return this.cmd("LRANGE", key, start, stop); }
  async hlen(key: string): Promise<number> { return this.cmd("HLEN", key); }
  async hgetall(key: string): Promise<Record<string, string>> {
    const arr: string[] = await this.cmd("HGETALL", key);
    const obj: Record<string, string> = {};
    if (Array.isArray(arr)) {
      for (let i = 0; i + 1 < arr.length; i += 2) obj[arr[i]] = arr[i + 1];
    }
    return obj;
  }
  async zcard(key: string): Promise<number> { return this.cmd("ZCARD", key); }
  async zrange(key: string, start: number, stop: number): Promise<string[]> { return this.cmd("ZRANGE", key, start, stop); }
  async memory(...args: Array<string | number>): Promise<number> { return this.cmd("MEMORY", ...args); }
  async ping(): Promise<string> { return this.cmd("PING"); }

  async quit(): Promise<void> {
    try { await this.cmd("QUIT"); } catch {}
    this.disconnect();
  }

  disconnect(): void {
    this.closed = true;
    this.socket?.destroy();
  }
}
