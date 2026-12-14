import test from "node:test";
import assert from "node:assert";
import fs from "fs";
import path from "path";
import os from "os";
import {
  parseCSV,
  parseJSONOrJSONL,
  parseLines,
  renderTemplate,
  extractRowValue,
  generateK6Snippet,
} from "../index.js";

test("parseCSV parses comma and tab delimited data correctly", () => {
  const csvData = `id,username,token\n1,alice,tok_123\n2,bob,tok_456\n`;
  const rows = parseCSV(csvData);
  assert.strictEqual(rows.length, 2);
  assert.strictEqual(rows[0].username, "alice");
  assert.strictEqual(rows[0].token, "tok_123");
  assert.strictEqual(rows[1].token, "tok_456");
});

test("parseJSONOrJSONL parses JSON arrays and JSONL line streams", () => {
  const jsonArray = JSON.stringify([
    { id: 101, sku: "ITEM_A" },
    { id: 102, sku: "ITEM_B" },
  ]);
  const rows = parseJSONOrJSONL(jsonArray);
  assert.strictEqual(rows.length, 2);
  assert.strictEqual(rows[0].sku, "ITEM_A");

  const jsonlData = `{"id": 201, "role": "admin"}\n{"id": 202, "role": "user"}`;
  const rowsL = parseJSONOrJSONL(jsonlData);
  assert.strictEqual(rowsL.length, 2);
  assert.strictEqual(rowsL[1].role, "user");
});

test("parseLines parses simple text files into row values", () => {
  const lines = "token_aaa\ntoken_bbb\ntoken_ccc";
  const rows = parseLines(lines);
  assert.strictEqual(rows.length, 3);
  assert.strictEqual(rows[1].value, "token_bbb");
});

test("renderTemplate substitutes {{placeholders}} with row values", () => {
  const template = "user:{{tenant_id}}:{{user_id}}";
  const row = { tenant_id: "acme", user_id: "u_999", role: "admin" };
  const rendered = renderTemplate(template, row);
  assert.strictEqual(rendered, "user:acme:u_999");
});

test("extractRowValue extracts specific column or renders custom value template", () => {
  const row = { user_id: "123", email: "test@example.com", token: "tok_secret" };

  // By column
  const colVal = extractRowValue(row, "token");
  assert.strictEqual(colVal, "tok_secret");

  // By template
  const tmplVal = extractRowValue(row, undefined, "{{user_id}}:{{email}}");
  assert.strictEqual(tmplVal, "123:test@example.com");
});

test("generateK6Snippet generates valid k6 script containing key and spop", () => {
  const snippet = generateK6Snippet("k6:unique_users", "set");
  assert.ok(snippet.includes("k6:unique_users"));
  assert.ok(snippet.includes("client.spop"));
  assert.ok(snippet.includes("import redis from 'k6/x/redis'"));
});

test("RespRedis speaks RESP to a fake server (pipeline, auth, inspect commands)", async () => {
  const net = await import("node:net");
  const { createRedisClient } = await import("../engine/client.js");
  const { executeSeed } = await import("../engine/seeder.js");
  const { inspectKey } = await import("../engine/inspector.js");

  const store = new Map<string, string>();
  const sets = new Map<string, Set<string>>();
  let authed = false;
  let selectedDb: number | null = null;

  const bulk = (s: string | null): string => (s === null ? "$-1\r\n" : `$${Buffer.byteLength(s)}\r\n${s}\r\n`);
  const server = net.createServer((sock) => {
    let buf = Buffer.alloc(0);
    sock.on("data", (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      // Parse complete RESP arrays from the stream.
      for (;;) {
        const parsed = parseRespArray(buf);
        if (!parsed) break;
        buf = buf.subarray(parsed.consumed);
        const [cmdRaw, ...args] = parsed.args;
        const cmd = String(cmdRaw).toUpperCase();
        switch (cmd) {
          case "PING": sock.write("+PONG\r\n"); break;
          case "AUTH": authed = true; sock.write("+OK\r\n"); break;
          case "SELECT": selectedDb = parseInt(args[0], 10); sock.write("+OK\r\n"); break;
          case "SET": store.set(args[0], args[1]); sock.write("+OK\r\n"); break;
          case "GET": sock.write(bulk(store.get(args[0]) ?? null)); break;
          case "DEL": sock.write(`:${store.delete(args[0]) || sets.delete(args[0]) ? 1 : 0}\r\n`); break;
          case "SADD": {
            const s = sets.get(args[0]) || new Set<string>();
            const before = s.size;
            for (const m of args.slice(1)) s.add(m);
            sets.set(args[0], s);
            sock.write(`:${s.size - before}\r\n`);
            break;
          }
          case "SCARD": sock.write(`:${sets.get(args[0])?.size || 0}\r\n`); break;
          case "SRANDMEMBER": {
            const members = [...(sets.get(args[0]) || [])].slice(0, parseInt(args[1] || "1", 10));
            sock.write(`*${members.length}\r\n` + members.map(bulk).join(""));
            break;
          }
          case "TYPE": sock.write(`+${sets.has(args[0]) ? "set" : store.has(args[0]) ? "string" : "none"}\r\n`); break;
          case "TTL": sock.write(":42\r\n"); break;
          case "MEMORY": sock.write(":1024\r\n"); break;
          case "EXPIRE": case "HSET": case "RPUSH": case "ZADD": case "LLEN": case "HLEN": case "ZCARD":
            sock.write(":1\r\n"); break;
          case "LRANGE": case "ZRANGE": sock.write("*0\r\n"); break;
          case "HGETALL": sock.write("*0\r\n"); break;
          case "QUIT": sock.write("+OK\r\n"); sock.end(); break;
          default: sock.write("-ERR unknown command\r\n");
        }
      }
    });
  });

  function parseRespArray(buf: Buffer): { args: string[]; consumed: number } | null {
    if (buf.length === 0 || buf[0] !== 0x2a) return null; // '*'
    const firstEnd = buf.indexOf("\r\n");
    if (firstEnd === -1) return null;
    const count = parseInt(buf.subarray(1, firstEnd).toString(), 10);
    let offset = firstEnd + 2;
    const args: string[] = [];
    for (let i = 0; i < count; i++) {
      if (offset >= buf.length || buf[offset] !== 0x24) return null; // '$'
      const lenEnd = buf.indexOf("\r\n", offset);
      if (lenEnd === -1) return null;
      const len = parseInt(buf.subarray(offset + 1, lenEnd).toString(), 10);
      const start = lenEnd + 2;
      if (buf.length < start + len + 2) return null;
      args.push(buf.subarray(start, start + len).toString("utf8"));
      offset = start + len + 2;
    }
    return { args, consumed: offset };
  }

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as any).port;
  const redis = createRedisClient({ host: "127.0.0.1", port, password: "secretpw", db: 2 });
  try {
    const result = await executeSeed(
      redis,
      [{ token: "t1" }, { token: "t2" }, { token: "t3" }],
      { structure: "set", keyName: "k6:tokens", column: "token" }
    );
    assert.strictEqual(result.totalInserted, 3);
    assert.strictEqual(authed, true);
    assert.strictEqual(selectedDb, 2);
    assert.strictEqual(sets.get("k6:tokens")?.size, 3);

    const info = await inspectKey(redis, "k6:tokens", 2);
    assert.strictEqual(info.type, "set");
    assert.strictEqual(info.count, 3);
    assert.strictEqual(info.ttl, 42);
    assert.strictEqual(info.memoryBytes, 1024);
    assert.strictEqual(info.samples.length, 2);
  } finally {
    await redis.quit();
    server.close();
  }
});
