import { RespRedis } from "./resp-client.js";
import { RedisConnectionOptions } from "../types.js";

/**
 * Create a Redis client (zero-dependency RESP implementation).
 */
export function createRedisClient(options: RedisConnectionOptions = {}): RespRedis {
  const url = options.url || process.env.REDIS_URL || process.env.REDIS_URI;

  if (url) {
    const u = new URL(url);
    return new RespRedis({
      host: u.hostname || "127.0.0.1",
      port: u.port ? parseInt(u.port, 10) : 6379,
      username: u.username ? decodeURIComponent(u.username) : undefined,
      password: u.password ? decodeURIComponent(u.password) : undefined,
      db: u.pathname && u.pathname !== "/" ? parseInt(u.pathname.slice(1), 10) || 0 : 0,
      tls: u.protocol === "rediss:",
    });
  }

  return new RespRedis({
    host: options.host || process.env.REDIS_HOST || "127.0.0.1",
    port: options.port || (process.env.REDIS_PORT ? parseInt(process.env.REDIS_PORT, 10) : 6379),
    password: options.password || process.env.REDIS_PASSWORD || undefined,
    db: options.db !== undefined ? options.db : (process.env.REDIS_DB ? parseInt(process.env.REDIS_DB, 10) : 0),
    tls: !!options.tls,
  });
}
