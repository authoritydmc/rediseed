#!/usr/bin/env node
"use strict";
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/index.ts
var src_exports = {};
__export(src_exports, {
  RespPipeline: () => RespPipeline,
  RespRedis: () => RespRedis,
  createRedisClient: () => createRedisClient,
  executeSeed: () => executeSeed,
  extractRowValue: () => extractRowValue,
  generateK6Snippet: () => generateK6Snippet,
  inspectKey: () => inspectKey,
  loadAndParseFile: () => loadAndParseFile,
  parseCSV: () => parseCSV,
  parseJSONOrJSONL: () => parseJSONOrJSONL,
  parseLines: () => parseLines,
  renderTemplate: () => renderTemplate
});
module.exports = __toCommonJS(src_exports);

// src/loaders/file.ts
var import_fs = __toESM(require("fs"));
var import_sync = require("csv-parse/sync");
function parseCSV(content, delimiter = ",") {
  const records = (0, import_sync.parse)(content, {
    columns: true,
    skip_empty_lines: true,
    trim: true,
    delimiter,
    cast: false
  });
  return records;
}
function parseJSONOrJSONL(content) {
  const trimmed = content.trim();
  if (trimmed.startsWith("[") && trimmed.endsWith("]")) {
    const parsed = JSON.parse(trimmed);
    if (!Array.isArray(parsed)) throw new Error("JSON root must be an array of objects.");
    return parsed;
  }
  const lines = trimmed.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const rows = [];
  for (const line of lines) {
    if (line.startsWith("{") && line.endsWith("}")) {
      rows.push(JSON.parse(line));
    } else {
      rows.push({ value: line });
    }
  }
  return rows;
}
function parseLines(content) {
  return content.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l) => ({ value: l }));
}
function loadAndParseFile(filePath) {
  if (!import_fs.default.existsSync(filePath)) {
    throw new Error(`File not found: ${filePath}`);
  }
  const content = import_fs.default.readFileSync(filePath, "utf8");
  const ext = filePath.split(".").pop()?.toLowerCase();
  if (ext === "csv") {
    return parseCSV(content);
  } else if (ext === "tsv") {
    return parseCSV(content, "	");
  } else if (ext === "json" || ext === "jsonl" || ext === "ndjson") {
    return parseJSONOrJSONL(content);
  } else if (ext === "txt") {
    return parseLines(content);
  }
  try {
    return parseJSONOrJSONL(content);
  } catch {
    try {
      return parseCSV(content);
    } catch {
      return parseLines(content);
    }
  }
}

// src/utils/template.ts
function renderTemplate(template, row) {
  return template.replace(/\{\{\s*([a-zA-Z0-9_-]+)\s*\}\}/g, (_, key) => {
    return row[key] !== void 0 ? String(row[key]) : "";
  });
}
function extractRowValue(row, column, valueTemplate) {
  if (valueTemplate) {
    return renderTemplate(valueTemplate, row);
  }
  if (column && row[column] !== void 0) {
    return String(row[column]);
  }
  const keys = Object.keys(row);
  if (keys.length === 1) {
    return String(row[keys[0]]);
  }
  return JSON.stringify(row);
}

// src/utils/k6.ts
function generateK6Snippet(keyName, structure) {
  if (structure === "set") {
    return `// ==========================================
// k6 Load Test - Redis Set Data Consumption
// Requirements: xk6-redis (k6 run --vus 50 --duration 1m script.js)
// ==========================================
import http from 'k6/http';
import { check, sleep } from 'k6';
import redis from 'k6/x/redis';

// Connect to Redis
const client = new redis.Client('redis://localhost:6379');

export const options = {
  vus: 50,
  duration: '1m',
};

export default function () {
  // Option A: Pop unique token (guarantees NO collision between VUs)
  const uniqueToken = client.spop('${keyName}');

  // Option B: Random sample (if token is reusable across VUs)
  // const uniqueToken = client.srandmember('${keyName}');

  if (!uniqueToken) {
    console.warn('Redis set "${keyName}" is exhausted!');
    return;
  }

  // Execute authenticated HTTP request using seeded token
  const res = http.get('https://api.example.com/v1/user/profile', {
    headers: {
      Authorization: \`Bearer \${uniqueToken}\`,
    },
  });

  check(res, {
    'status is 200': (r) => r.status === 200,
  });

  sleep(0.1);
}
`;
  }
  if (structure === "list") {
    return `// ==========================================
// k6 Load Test - Redis Queue / List FIFO
// Requirements: xk6-redis
// ==========================================
import http from 'k6/http';
import { check } from 'k6';
import redis from 'k6/x/redis';

const client = new redis.Client('redis://localhost:6379');

export default function () {
  // Pop from FIFO queue
  const item = client.lpop('${keyName}');

  if (!item) {
    console.warn('Queue "${keyName}" is empty!');
    return;
  }

  const payload = JSON.parse(item);
  const res = http.post('https://api.example.com/v1/orders', JSON.stringify(payload), {
    headers: { 'Content-Type': 'application/json' },
  });

  check(res, { 'status is 201': (r) => r.status === 201 });
}
`;
  }
  return `// ==========================================
// k6 Load Test - Redis Key-Value Fetch
// Requirements: xk6-redis
// ==========================================
import http from 'k6/http';
import { check } from 'k6';
import redis from 'k6/x/redis';

const client = new redis.Client('redis://localhost:6379');

export default function () {
  const value = client.get('${keyName}');
  const res = http.get(\`https://api.example.com/v1/item/\${value}\`);
  check(res, { 'status is 200': (r) => r.status === 200 });
}
`;
}

// src/engine/resp-client.ts
var import_node_net = __toESM(require("net"));
var import_node_tls = __toESM(require("tls"));
function parseReply(buf) {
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
      const arr = [];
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
function encodeCommand(args) {
  let out = `*${args.length}\r
`;
  for (const a of args) {
    const s = String(a);
    out += `$${Buffer.byteLength(s)}\r
${s}\r
`;
  }
  return Buffer.from(out, "utf8");
}
var RespPipeline = class {
  constructor(client) {
    this.client = client;
  }
  client;
  commands = [];
  sadd(key, ...members) {
    this.commands.push(["SADD", key, ...members]);
    return this;
  }
  rpush(key, ...values) {
    this.commands.push(["RPUSH", key, ...values]);
    return this;
  }
  set(key, value, ...extra) {
    this.commands.push(["SET", key, value, ...extra]);
    return this;
  }
  hset(key, obj) {
    const flat = [];
    for (const [k, v] of Object.entries(obj)) flat.push(k, v);
    this.commands.push(["HSET", key, ...flat]);
    return this;
  }
  expire(key, seconds) {
    this.commands.push(["EXPIRE", key, seconds]);
    return this;
  }
  zadd(key, score, member) {
    this.commands.push(["ZADD", key, score, member]);
    return this;
  }
  del(key) {
    this.commands.push(["DEL", key]);
    return this;
  }
  async exec() {
    return this.client.execPipeline(this.commands);
  }
};
var RespRedis = class {
  opts;
  socket;
  buffer = Buffer.alloc(0);
  queue = [];
  closed = false;
  failed = false;
  readyResolve;
  readyReject;
  ready;
  constructor(options = {}) {
    this.opts = {
      host: options.host || "127.0.0.1",
      port: options.port || 6379,
      db: options.db || 0,
      tls: !!options.tls,
      username: options.username,
      password: options.password
    };
    this.ready = new Promise((resolve, reject) => {
      this.readyResolve = resolve;
      this.readyReject = reject;
    });
    this.ready.catch(() => {
    });
    this.connect();
  }
  connect() {
    const { host, port, tls: useTls } = this.opts;
    const socket = useTls ? import_node_tls.default.connect({ host, port, servername: host }) : import_node_net.default.createConnection({ host, port });
    this.socket = socket;
    let handshakeDone = false;
    const onConnect = async () => {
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
    socket.on("data", (chunk) => {
      this.buffer = Buffer.concat([this.buffer, chunk]);
      this.drain();
    });
    socket.on("error", (err) => this.fail(err));
    socket.on("close", () => {
      if (!this.closed) this.fail(new Error("Redis connection closed"));
    });
  }
  fail(err) {
    if (this.failed) return;
    this.failed = true;
    this.readyReject(err);
    const pending = this.queue.splice(0);
    for (const cb of pending) cb.reject(err);
  }
  drain() {
    for (; ; ) {
      const parsed = parseReply(this.buffer);
      if (!parsed) return;
      this.buffer = this.buffer.subarray(parsed.consumed);
      const cb = this.queue.shift();
      if (!cb) continue;
      if (parsed.error) cb.reject(parsed.error);
      else cb.resolve(parsed.value);
    }
  }
  rawCommand(...args) {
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
  async execPipeline(commands) {
    await this.ready;
    if (commands.length === 0) return [];
    if (this.closed || !this.socket) throw new Error("Redis connection is closed");
    const results = new Array(commands.length);
    let remaining = commands.length;
    return new Promise((resolve) => {
      commands.forEach((args, i) => {
        this.queue.push({
          resolve: (v) => {
            results[i] = [null, v];
            if (--remaining === 0) resolve(results);
          },
          reject: (e) => {
            results[i] = [e instanceof Error ? e : new Error(String(e)), null];
            if (--remaining === 0) resolve(results);
          }
        });
      });
      this.socket.write(Buffer.concat(commands.map(encodeCommand)));
    });
  }
  pipeline() {
    return new RespPipeline(this);
  }
  async cmd(...args) {
    await this.ready;
    return this.rawCommand(...args);
  }
  // Command surface used by rediseed (seeder + inspector)
  async del(key) {
    return this.cmd("DEL", key);
  }
  async set(key, value, ...extra) {
    return this.cmd("SET", key, value, ...extra);
  }
  async get(key) {
    return this.cmd("GET", key);
  }
  async sadd(key, ...members) {
    return this.cmd("SADD", key, ...members);
  }
  async rpush(key, ...values) {
    return this.cmd("RPUSH", key, ...values);
  }
  async hset(key, obj) {
    const flat = [];
    for (const [k, v] of Object.entries(obj)) flat.push(k, v);
    return this.cmd("HSET", key, ...flat);
  }
  async expire(key, seconds) {
    return this.cmd("EXPIRE", key, seconds);
  }
  async zadd(key, score, member) {
    return this.cmd("ZADD", key, score, member);
  }
  async type(key) {
    return this.cmd("TYPE", key);
  }
  async ttl(key) {
    return this.cmd("TTL", key);
  }
  async scard(key) {
    return this.cmd("SCARD", key);
  }
  async srandmember(key, count) {
    return count !== void 0 ? this.cmd("SRANDMEMBER", key, count) : this.cmd("SRANDMEMBER", key);
  }
  async llen(key) {
    return this.cmd("LLEN", key);
  }
  async lrange(key, start, stop) {
    return this.cmd("LRANGE", key, start, stop);
  }
  async hlen(key) {
    return this.cmd("HLEN", key);
  }
  async hgetall(key) {
    const arr = await this.cmd("HGETALL", key);
    const obj = {};
    if (Array.isArray(arr)) {
      for (let i = 0; i + 1 < arr.length; i += 2) obj[arr[i]] = arr[i + 1];
    }
    return obj;
  }
  async zcard(key) {
    return this.cmd("ZCARD", key);
  }
  async zrange(key, start, stop) {
    return this.cmd("ZRANGE", key, start, stop);
  }
  async memory(...args) {
    return this.cmd("MEMORY", ...args);
  }
  async ping() {
    return this.cmd("PING");
  }
  async quit() {
    try {
      await this.cmd("QUIT");
    } catch {
    }
    this.disconnect();
  }
  disconnect() {
    this.closed = true;
    this.socket?.destroy();
  }
};

// src/engine/client.ts
function createRedisClient(options = {}) {
  const url = options.url || process.env.REDIS_URL || process.env.REDIS_URI;
  if (url) {
    const u = new URL(url);
    return new RespRedis({
      host: u.hostname || "127.0.0.1",
      port: u.port ? parseInt(u.port, 10) : 6379,
      username: u.username ? decodeURIComponent(u.username) : void 0,
      password: u.password ? decodeURIComponent(u.password) : void 0,
      db: u.pathname && u.pathname !== "/" ? parseInt(u.pathname.slice(1), 10) || 0 : 0,
      tls: u.protocol === "rediss:"
    });
  }
  return new RespRedis({
    host: options.host || process.env.REDIS_HOST || "127.0.0.1",
    port: options.port || (process.env.REDIS_PORT ? parseInt(process.env.REDIS_PORT, 10) : 6379),
    password: options.password || process.env.REDIS_PASSWORD || void 0,
    db: options.db !== void 0 ? options.db : process.env.REDIS_DB ? parseInt(process.env.REDIS_DB, 10) : 0,
    tls: !!options.tls
  });
}

// src/engine/seeder.ts
async function executeSeed(redis, rows, options) {
  const startTime = Date.now();
  const batchSize = options.batchSize || 1e3;
  let totalInserted = 0;
  const uniqueKeys = /* @__PURE__ */ new Set();
  if (options.flushFirst && options.keyName && !options.keyName.includes("{{")) {
    await redis.del(options.keyName);
  }
  for (let i = 0; i < rows.length; i += batchSize) {
    const batch = rows.slice(i, i + batchSize);
    const pipeline = redis.pipeline();
    for (const row of batch) {
      const targetKey = options.keyName ? renderTemplate(options.keyName, row) : "seed:data";
      uniqueKeys.add(targetKey);
      const val = extractRowValue(row, options.column, options.valueTemplate);
      switch (options.structure) {
        case "set":
          pipeline.sadd(targetKey, val);
          break;
        case "list":
          pipeline.rpush(targetKey, val);
          break;
        case "string":
          if (options.ttl) {
            pipeline.set(targetKey, val, "EX", options.ttl);
          } else {
            pipeline.set(targetKey, val);
          }
          break;
        case "hash":
          const hashFields = {};
          for (const [k, v] of Object.entries(row)) {
            hashFields[k] = typeof v === "object" ? JSON.stringify(v) : String(v);
          }
          pipeline.hset(targetKey, hashFields);
          if (options.ttl) {
            pipeline.expire(targetKey, options.ttl);
          }
          break;
        case "zset":
          const score = options.scoreColumn && row[options.scoreColumn] !== void 0 ? parseFloat(row[options.scoreColumn]) || 0 : Date.now();
          pipeline.zadd(targetKey, score, val);
          break;
      }
    }
    await pipeline.exec();
    totalInserted += batch.length;
  }
  const elapsedMs = Math.max(1, Date.now() - startTime);
  const opsPerSec = Math.round(totalInserted / elapsedMs * 1e3);
  return {
    totalProcessed: rows.length,
    totalInserted,
    elapsedMs,
    opsPerSec,
    structure: options.structure,
    keysAffected: uniqueKeys.size
  };
}

// src/engine/inspector.ts
async function inspectKey(redis, key, sampleCount = 5) {
  const [type, ttl] = await Promise.all([
    redis.type(key),
    redis.ttl(key)
  ]);
  let count = 0;
  let samples = [];
  switch (type) {
    case "set":
      count = await redis.scard(key);
      samples = await redis.srandmember(key, sampleCount) || [];
      break;
    case "list":
      count = await redis.llen(key);
      samples = await redis.lrange(key, 0, sampleCount - 1) || [];
      break;
    case "hash":
      count = await redis.hlen(key);
      const hashData = await redis.hgetall(key);
      samples = Object.entries(hashData).slice(0, sampleCount).map(([k, v]) => `${k}: ${v}`);
      break;
    case "zset":
      count = await redis.zcard(key);
      samples = await redis.zrange(key, 0, sampleCount - 1) || [];
      break;
    case "string":
      count = 1;
      const val = await redis.get(key);
      samples = val ? [val] : [];
      break;
  }
  let memoryBytes;
  try {
    const memory = await redis.memory("USAGE", key);
    if (typeof memory === "number") memoryBytes = memory;
  } catch {
  }
  return {
    key,
    type,
    count,
    memoryBytes,
    ttl,
    samples
  };
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  RespPipeline,
  RespRedis,
  createRedisClient,
  executeSeed,
  extractRowValue,
  generateK6Snippet,
  inspectKey,
  loadAndParseFile,
  parseCSV,
  parseJSONOrJSONL,
  parseLines,
  renderTemplate
});
