#!/usr/bin/env node
"use strict";
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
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

// src/cli.ts
var import_commander = require("commander");
var import_fs2 = __toESM(require("fs"));
var import_path = __toESM(require("path"));

// src/utils/colors.ts
var isColorSupported = !!process.stdout.isTTY && !process.env.NO_COLOR && process.env.TERM !== "dumb";
function wrap(open, close) {
  return (s) => isColorSupported ? `\x1B[${open}m${s}\x1B[${close}m` : String(s);
}
var colors = {
  reset: wrap(0, 0),
  bold: wrap(1, 22),
  dim: wrap(2, 22),
  italic: wrap(3, 23),
  underline: wrap(4, 24),
  blink: wrap(5, 25),
  inverse: wrap(7, 27),
  hidden: wrap(8, 28),
  strikethrough: wrap(9, 29),
  black: wrap(30, 39),
  red: wrap(31, 39),
  green: wrap(32, 39),
  yellow: wrap(33, 39),
  blue: wrap(34, 39),
  magenta: wrap(35, 39),
  cyan: wrap(36, 39),
  white: wrap(37, 39),
  gray: wrap(90, 39),
  brightBlack: wrap(90, 39),
  brightRed: wrap(91, 39),
  brightGreen: wrap(92, 39),
  brightYellow: wrap(93, 39),
  brightBlue: wrap(94, 39),
  brightMagenta: wrap(95, 39),
  brightCyan: wrap(96, 39),
  brightWhite: wrap(97, 39),
  bgBlack: wrap(40, 49),
  bgRed: wrap(41, 49),
  bgGreen: wrap(42, 49),
  bgYellow: wrap(43, 49),
  bgBlue: wrap(44, 49),
  bgMagenta: wrap(45, 49),
  bgCyan: wrap(46, 49),
  bgWhite: wrap(47, 49),
  bgBrightBlack: wrap(100, 49),
  bgBrightRed: wrap(101, 49),
  bgBrightGreen: wrap(102, 49),
  bgBrightYellow: wrap(103, 49),
  bgBrightBlue: wrap(104, 49),
  bgBrightMagenta: wrap(105, 49),
  bgBrightCyan: wrap(106, 49),
  bgBrightWhite: wrap(107, 49)
};
var colors_default = Object.assign(colors, { isColorSupported });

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

// src/cli.ts
function pkgVersion() {
  try {
    return JSON.parse(import_fs2.default.readFileSync(import_path.default.join(import_path.default.dirname(import_fs2.default.realpathSync(process.argv[1])), "..", "package.json"), "utf-8")).version;
  } catch {
    return "0.0.0";
  }
}
async function main() {
  const program = new import_commander.Command();
  program.name("rediseed").description(
    "Blazing-fast Redis data seeder & loader from CSV, JSON, and line streams for k6 load testing & staging fixtures."
  ).version(pkgVersion(), "-v, --version", "Output current version");
  program.option("-u, --url <url>", "Redis connection URL (e.g. redis://localhost:6379 or rediss:// for TLS)").option("-h, --host <host>", "Redis host", "127.0.0.1").option("-p, --port <port>", "Redis port", "6379").option("-a, --password <password>", "Redis auth password").option("-n, --db <db>", "Redis database index (0-15)", "0").option("--tls", "Enable TLS connection", false);
  program.command("seed <file>").description("Load and seed data from CSV, JSON, or TXT file into Redis").option("-s, --structure <type>", "Redis structure: set, list, hash, string, zset", "set").option("-k, --key <name>", "Destination Redis key name or template (e.g. 'k6:user_ids' or 'user:{{id}}')", "seed:data").option("-c, --column <col>", "Extract specific column/property (for set, list, string)").option("--value <template>", "Value template for string/hash (e.g. '{{email}}:{{token}}')").option("--score-column <col>", "Column for zset score (defaults to timestamp)").option("-b, --batch-size <size>", "Pipeline batch size", "1000").option("--ttl <seconds>", "TTL expiration in seconds for keys").option("--flush", "Delete destination key before inserting", false).option("--dry-run", "Preview parsing and first 5 rows without writing to Redis", false).action(async (file, options) => {
    try {
      const globalOpts = program.opts();
      console.log(colors_default.bold(`
\u{1F331} rediseed \u2014 Loading data from: ${colors_default.cyan(file)}`));
      const rows = loadAndParseFile(file);
      console.log(`  \u2022 Parsed ${colors_default.green(rows.length.toLocaleString())} records.`);
      if (options.dryRun) {
        console.log(colors_default.yellow("\n[DRY RUN PREVIEW - First 5 items]"));
        for (const row of rows.slice(0, 5)) {
          console.log("  ", JSON.stringify(row));
        }
        console.log(colors_default.dim(`
Would insert ${rows.length} items into Redis structure '${options.structure}' with key '${options.key}'.
`));
        return;
      }
      const redis = createRedisClient({
        url: globalOpts.url,
        host: globalOpts.host,
        port: parseInt(globalOpts.port, 10),
        password: globalOpts.password,
        db: parseInt(globalOpts.db, 10),
        tls: globalOpts.tls
      });
      const result = await executeSeed(redis, rows, {
        structure: options.structure,
        keyName: options.key,
        column: options.column,
        valueTemplate: options.value,
        scoreColumn: options.scoreColumn,
        batchSize: parseInt(options.batchSize, 10),
        flushFirst: options.flush,
        ttl: options.ttl ? parseInt(options.ttl, 10) : void 0
      });
      await redis.quit();
      console.log(colors_default.green(`
\u2714 Seeding completed successfully!`));
      console.log(`  \u2022 Structure: ${colors_default.cyan(result.structure.toUpperCase())}`);
      console.log(`  \u2022 Target Key: ${colors_default.cyan(options.key)}`);
      console.log(`  \u2022 Total Items: ${colors_default.bold(result.totalInserted.toLocaleString())}`);
      console.log(`  \u2022 Speed: ${colors_default.bold(result.opsPerSec.toLocaleString())} ops/sec (${result.elapsedMs}ms)
`);
    } catch (err) {
      console.error(colors_default.red(`\u2716 Error: ${err.message || err}`));
      process.exit(1);
    }
  });
  program.command("set <keyName> <file>").description("Shortcut to load a file column directly into a Redis Set (ideal for k6 SPOP unique IDs)").option("-c, --column <col>", "Extract specific column name from CSV/JSON").option("--flush", "Delete set before inserting", false).action(async (keyName, file, options) => {
    try {
      const globalOpts = program.opts();
      const rows = loadAndParseFile(file);
      const redis = createRedisClient({
        url: globalOpts.url,
        host: globalOpts.host,
        port: parseInt(globalOpts.port, 10),
        password: globalOpts.password,
        db: parseInt(globalOpts.db, 10),
        tls: globalOpts.tls
      });
      const result = await executeSeed(redis, rows, {
        structure: "set",
        keyName,
        column: options.column,
        flushFirst: options.flush
      });
      await redis.quit();
      console.log(colors_default.green(`
\u2714 Successfully loaded ${result.totalInserted.toLocaleString()} unique items into Redis Set: ${colors_default.cyan(keyName)} (${result.elapsedMs}ms)`));
    } catch (err) {
      console.error(colors_default.red(`\u2716 Error: ${err.message || err}`));
      process.exit(1);
    }
  });
  program.command("inspect <key>").description("Inspect item count, data type, memory usage, and samples from a Redis key").option("-s, --samples <count>", "Number of sample items to preview", "5").action(async (key, options) => {
    try {
      const globalOpts = program.opts();
      const redis = createRedisClient({
        url: globalOpts.url,
        host: globalOpts.host,
        port: parseInt(globalOpts.port, 10),
        password: globalOpts.password,
        db: parseInt(globalOpts.db, 10),
        tls: globalOpts.tls
      });
      const info = await inspectKey(redis, key, parseInt(options.samples, 10));
      await redis.quit();
      console.log(`
${colors_default.bold("\u{1F50D} Redis Key Inspector")}`);
      console.log(`  \u2022 Key: ${colors_default.cyan(info.key)}`);
      console.log(`  \u2022 Type: ${colors_default.green(info.type.toUpperCase())}`);
      console.log(`  \u2022 Total Items: ${colors_default.bold(info.count.toLocaleString())}`);
      console.log(`  \u2022 TTL: ${info.ttl === -1 ? "No Expiration" : `${info.ttl}s`}`);
      if (info.memoryBytes) {
        console.log(`  \u2022 Memory Usage: ${(info.memoryBytes / 1024).toFixed(2)} KB`);
      }
      console.log(`
${colors_default.bold("Sample Items:")}`);
      for (const sample of info.samples) {
        console.log(`  \u2022 ${sample}`);
      }
      console.log("");
    } catch (err) {
      console.error(colors_default.red(`\u2716 Error: ${err.message || err}`));
      process.exit(1);
    }
  });
  program.command("k6 <key>").description("Generate ready-to-use k6 load test script snippet consuming this Redis key").option("-s, --structure <type>", "Redis structure (set, list, string)", "set").action((key, options) => {
    const snippet = generateK6Snippet(key, options.structure);
    console.log(`
${snippet}
`);
  });
  await program.parseAsync(process.argv);
}
main().catch((err) => {
  console.error(err);
  process.exit(1);
});
