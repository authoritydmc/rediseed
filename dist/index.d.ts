type RedisStructure = "set" | "list" | "hash" | "string" | "zset";
interface RedisConnectionOptions {
    url?: string;
    host?: string;
    port?: number;
    password?: string;
    db?: number;
    tls?: boolean;
}
interface SeedOptions extends RedisConnectionOptions {
    structure: RedisStructure;
    keyName?: string;
    column?: string;
    valueTemplate?: string;
    scoreColumn?: string;
    batchSize?: number;
    flushFirst?: boolean;
    ttl?: number;
    dryRun?: boolean;
}
interface SeedResult {
    totalProcessed: number;
    totalInserted: number;
    elapsedMs: number;
    opsPerSec: number;
    structure: RedisStructure;
    keysAffected: number;
}
interface ParsedRow {
    [key: string]: any;
}

/**
 * Parse a CSV string or file content into array of row objects.
 */
declare function parseCSV(content: string, delimiter?: string): ParsedRow[];
/**
 * Parse a JSON array, single JSON object, or JSONL string into array of row objects.
 */
declare function parseJSONOrJSONL(content: string): ParsedRow[];
/**
 * Parse plain text lines into { value: line } rows.
 */
declare function parseLines(content: string): ParsedRow[];
/**
 * Auto-detect file format from extension and contents.
 */
declare function loadAndParseFile(filePath: string): ParsedRow[];

/**
 * Render template string replacing `{{variable}}` with values from row.
 */
declare function renderTemplate(template: string, row: ParsedRow): string;
/**
 * Extract item value from row based on column or template.
 */
declare function extractRowValue(row: ParsedRow, column?: string, valueTemplate?: string): string;

/**
 * Generate ready-to-use k6 test script snippets using xk6-redis or HTTP mocks.
 */
declare function generateK6Snippet(keyName: string, structure: RedisStructure): string;

/**
 * Minimal zero-dependency RESP2 Redis client covering exactly the command
 * surface rediseed uses (strings, sets, lists, hashes, zsets, pipelines,
 * AUTH/SELECT, TLS via rediss://). No auto-reconnect: a dropped connection
 * rejects pending commands loudly instead of retrying silently, which is
 * the right behaviour for a short-lived batch seeding/inspection CLI.
 */
interface RespConnectionOptions {
    host?: string;
    port?: number;
    username?: string;
    password?: string;
    db?: number;
    tls?: boolean;
}
declare class RespPipeline {
    private client;
    private commands;
    constructor(client: RespRedis);
    sadd(key: string, ...members: string[]): this;
    rpush(key: string, ...values: string[]): this;
    set(key: string, value: string, ...extra: Array<string | number>): this;
    hset(key: string, obj: Record<string, string>): this;
    expire(key: string, seconds: number): this;
    zadd(key: string, score: number, member: string): this;
    del(key: string): this;
    exec(): Promise<Array<[Error | null, any]>>;
}
declare class RespRedis {
    private opts;
    private socket;
    private buffer;
    private queue;
    private closed;
    private failed;
    private readyResolve;
    private readyReject;
    readonly ready: Promise<void>;
    constructor(options?: RespConnectionOptions);
    private connect;
    private fail;
    private drain;
    private rawCommand;
    execPipeline(commands: Array<Array<string | number>>): Promise<Array<[Error | null, any]>>;
    pipeline(): RespPipeline;
    private cmd;
    del(key: string): Promise<number>;
    set(key: string, value: string, ...extra: Array<string | number>): Promise<string>;
    get(key: string): Promise<string | null>;
    sadd(key: string, ...members: string[]): Promise<number>;
    rpush(key: string, ...values: string[]): Promise<number>;
    hset(key: string, obj: Record<string, string>): Promise<number>;
    expire(key: string, seconds: number): Promise<number>;
    zadd(key: string, score: number, member: string): Promise<number>;
    type(key: string): Promise<string>;
    ttl(key: string): Promise<number>;
    scard(key: string): Promise<number>;
    srandmember(key: string, count?: number): Promise<string | string[] | null>;
    llen(key: string): Promise<number>;
    lrange(key: string, start: number, stop: number): Promise<string[]>;
    hlen(key: string): Promise<number>;
    hgetall(key: string): Promise<Record<string, string>>;
    zcard(key: string): Promise<number>;
    zrange(key: string, start: number, stop: number): Promise<string[]>;
    memory(...args: Array<string | number>): Promise<number>;
    ping(): Promise<string>;
    quit(): Promise<void>;
    disconnect(): void;
}

/**
 * Create a Redis client (zero-dependency RESP implementation).
 */
declare function createRedisClient(options?: RedisConnectionOptions): RespRedis;

/**
 * Execute high-speed batched seeding into Redis using pipelines.
 */
declare function executeSeed(redis: RespRedis, rows: ParsedRow[], options: SeedOptions): Promise<SeedResult>;

interface KeyInspection {
    key: string;
    type: string;
    count: number;
    memoryBytes?: number;
    ttl: number;
    samples: string[];
}
/**
 * Inspect a Redis key (count, type, memory, and sample items).
 */
declare function inspectKey(redis: RespRedis, key: string, sampleCount?: number): Promise<KeyInspection>;

export { RespPipeline, RespRedis, createRedisClient, executeSeed, extractRowValue, generateK6Snippet, inspectKey, loadAndParseFile, parseCSV, parseJSONOrJSONL, parseLines, renderTemplate };
export type { KeyInspection, ParsedRow, RedisConnectionOptions, RedisStructure, RespConnectionOptions, SeedOptions, SeedResult };
