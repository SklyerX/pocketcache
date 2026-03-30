import http from "http";
import path from "path";
import fs from "fs";
import { spawn, ChildProcess } from "child_process";
import type {
  PocketCacheOptions,
  SpawnOptions,
  SetOptions,
  GetResponse,
  DelResponse,
  ExpireResponse,
  TtlResponse,
  IncrDecrResponse,
  HSetResponse,
  PublishResponse,
  SubscribeCallback,
  UnsubscribeFn,
} from "./types";

const BINARY_EXT = process.platform === "win32" ? ".exe" : "";
const BINARY_PATH = path.join(
  __dirname,
  "..",
  "bin",
  `pocketcache-bin${BINARY_EXT}`,
);

export class PocketCache {
  private readonly authKey: string;
  private host: string;
  private _port: number;
  private _isActive: boolean = false;
  private child: ChildProcess | null = null;

  constructor(options: PocketCacheOptions) {
    this.host = options.host ?? "localhost";
    this._port = options.port ?? 8287;
    this.authKey = options.authKey;
  }

  get isActive(): boolean {
    return this._isActive;
  }

  get port(): number {
    return this._port;
  }

  private get baseUrl(): string {
    return `http://${this.host}:${this._port}`;
  }

  spawn(options?: SpawnOptions): Promise<void> {
    return new Promise((resolve, reject) => {
      if (this._isActive) {
        resolve();
        return;
      }

      if (!fs.existsSync(BINARY_PATH)) {
        reject(
          new Error(
            `pocketcache binary not found at ${BINARY_PATH}. Run \`pnpm install\` to download it.`,
          ),
        );
        return;
      }

      const args = [
        `--authkey=${this.authKey}`,
        `--port=${options?.port ?? this._port}`,
      ];

      if (options?.persist) {
        args.push("--persist");
      }

      const child = spawn(BINARY_PATH, args, {
        stdio: ["ignore", "pipe", "pipe"],
      });
      this.child = child;

      let settled = false;

      const fail = (err: Error) => {
        if (settled) return;
        settled = true;
        this._isActive = false;
        this.child = null;
        reject(err);
      };

      child.on("error", fail);

      child.on("exit", (code) => {
        this._isActive = false;
        this.child = null;
        if (!settled) {
          fail(new Error(`pocketcache exited with code ${code} before becoming ready`));
        }
      });

      child.stderr?.on("data", (chunk: Buffer) => {
        if (!settled) {
          fail(new Error(`pocketcache stderr: ${chunk.toString().trim()}`));
        }
      });

      child.stdout?.on("data", (chunk: Buffer) => {
        if (settled) return;
        const text = chunk.toString();
        const portMatch = text.match(/ACTIVE_PORT=(\d+)/);
        if (!portMatch) return;

        this._port = parseInt(portMatch[1], 10);

        // ACTIVE_PORT is printed before app.Listen() — poll until the HTTP
        // server is actually accepting connections before resolving.
        this.waitForReady(child)
          .then(() => {
            if (settled) return;
            settled = true;
            this._isActive = true;
            resolve();
          })
          .catch(fail);
      });
    });
  }

  private waitForReady(child: ChildProcess): Promise<void> {
    return new Promise((resolve, reject) => {
      let attempts = 0;
      const maxAttempts = 30;

      const check = () => {
        if (child.exitCode !== null) {
          reject(new Error(`pocketcache process exited (code ${child.exitCode}) before becoming ready`));
          return;
        }

        fetch(`${this.baseUrl}/`, {
          headers: { "X-Server-Key": this.authKey },
        })
          .then((res) => {
            if (res.ok) {
              resolve();
            } else {
              retry();
            }
          })
          .catch(() => retry());
      };

      const retry = () => {
        if (++attempts >= maxAttempts) {
          reject(new Error("pocketcache server did not become ready in time"));
          return;
        }
        setTimeout(check, 100);
      };

      check();
    });
  }

  stop(): void {
    this.child?.kill();
    this._isActive = false;
    this.child = null;
  }

  private assertActive(): void {
    if (!this._isActive) {
      throw new Error(
        "pocketcache is not active. Call spawn() and await it before using the client.",
      );
    }
  }

  private async request<T>(
    method: string,
    path: string,
    body?: unknown,
  ): Promise<T> {
    this.assertActive();

    const res = await fetch(`${this.baseUrl}${path}`, {
      method,
      headers: {
        "Content-Type": "application/json",
        "X-Server-Key": this.authKey,
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });

    if (!res.ok) {
      const text = await res.text();
      throw new Error(`pocketcache ${method} ${path} → ${res.status}: ${text}`);
    }

    const contentType = res.headers.get("content-type") ?? "";
    if (!contentType.includes("application/json")) return undefined as T;
    const text = await res.text();
    return text ? JSON.parse(text) : (undefined as T);
  }

  async set(key: string, value: unknown, options?: SetOptions): Promise<void> {
    await this.request("POST", "/set", {
      key,
      value,
      expiry: options?.expiry ?? 0,
    });
  }

  async get<T = unknown>(key: string): Promise<T | null> {
    try {
      const res = await this.request<GetResponse<T>>(
        "GET",
        `/get/${encodeURIComponent(key)}`,
      );
      return res.data;
    } catch (err) {
      if (err instanceof Error && err.message.includes("404")) return null;
      throw err;
    }
  }

  async del(key: string): Promise<boolean> {
    const res = await this.request<DelResponse>(
      "DELETE",
      `/del/${encodeURIComponent(key)}`,
    );
    return res.existed;
  }

  async expire(key: string, expiry: number): Promise<boolean> {
    const res = await this.request<ExpireResponse>(
      "POST",
      `/expire/${encodeURIComponent(key)}`,
      { expiry },
    );
    return res.data.existed;
  }

  async ttl(key: string): Promise<number> {
    const res = await this.request<TtlResponse>(
      "GET",
      `/ttl/${encodeURIComponent(key)}`,
    );
    return res.data.ttl;
  }

  async incr(key: string): Promise<number> {
    const res = await this.request<IncrDecrResponse>(
      "POST",
      `/incr/${encodeURIComponent(key)}`,
    );
    return res.data.value;
  }

  async decr(key: string): Promise<number> {
    const res = await this.request<IncrDecrResponse>(
      "POST",
      `/decr/${encodeURIComponent(key)}`,
    );
    return res.data.value;
  }

  async hset(key: string, field: string, value: unknown): Promise<boolean> {
    const res = await this.request<HSetResponse>(
      "POST",
      `/hset/${encodeURIComponent(key)}`,
      { field, value },
    );
    return res.data.exists;
  }

  async hget<T = unknown>(key: string, field: string): Promise<T | null> {
    const res = await this.request<GetResponse<T>>(
      "GET",
      `/hget/${encodeURIComponent(key)}/${encodeURIComponent(field)}`,
    );
    return res.data ?? null;
  }

  async hgetall<T = Record<string, unknown>>(key: string): Promise<T | null> {
    const res = await this.request<GetResponse<T>>(
      "GET",
      `/hgetall/${encodeURIComponent(key)}`,
    );
    return res.data ?? null;
  }

  async publish(channel: string, payload: unknown): Promise<void> {
    await this.request<PublishResponse>(
      "POST",
      `/publish/${encodeURIComponent(channel)}`,
      { payload },
    );
  }

  subscribe(channel: string, callback: SubscribeCallback): UnsubscribeFn {
    this.assertActive();

    const url = new URL(
      `/subscribe/${encodeURIComponent(channel)}`,
      this.baseUrl,
    );
    const req = http.get(
      url.toString(),
      { headers: { "X-Server-Key": this.authKey }, agent: false },
      (res) => {
        let buffer = "";
        res.setEncoding("utf8");

        res.on("data", (chunk: string) => {
          buffer += chunk;
          const lines = buffer.split("\n");
          buffer = lines.pop() ?? "";

          for (const line of lines) {
            if (line.startsWith("data: ")) {
              try {
                callback(JSON.parse(line.slice(6)));
              } catch {
                // ignore malformed frames
              }
            }
          }
        });
      },
    );

    return () => req.destroy();
  }
}
