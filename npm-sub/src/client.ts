import http from "http";
import type {
  PocketCacheSubOptions,
  SubscribeCallback,
  UnsubscribeFn,
} from "./types";

export class PocketCacheSub {
  private readonly host: string;
  private readonly port: number;
  private readonly authKey: string;

  constructor(options: PocketCacheSubOptions) {
    this.host = options.host ?? "localhost";
    this.port = options.port ?? 8287;
    this.authKey = options.authKey;
  }

  subscribe<T = unknown>(channel: string, callback: SubscribeCallback<T>): UnsubscribeFn {
    const url = new URL(`/subscribe/${encodeURIComponent(channel)}`, `http://${this.host}:${this.port}`);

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
            if (!line.startsWith("data: ")) continue;
            try {
              const data = JSON.parse(line.slice(6)) as T;
              callback({ channel, data });
            } catch {
              // ignore malformed frames
            }
          }
        });
      },
    );

    req.on("error", () => {
      // connection dropped — let caller decide whether to re-subscribe
    });

    return () => req.destroy();
  }

  subscribeMany<T = unknown>(channels: string[], callback: SubscribeCallback<T>): UnsubscribeFn {
    const unsubs = channels.map((ch) => this.subscribe<T>(ch, callback));
    return () => unsubs.forEach((fn) => fn());
  }
}
