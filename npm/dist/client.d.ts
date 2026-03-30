import type { PocketCacheOptions, SpawnOptions, SetOptions, SubscribeCallback, UnsubscribeFn } from "./types";
export declare class PocketCache {
    private readonly authKey;
    private host;
    private _port;
    private _isActive;
    private child;
    constructor(options: PocketCacheOptions);
    get isActive(): boolean;
    get port(): number;
    private get baseUrl();
    spawn(options?: SpawnOptions): Promise<void>;
    private waitForReady;
    stop(): void;
    private assertActive;
    private request;
    set(key: string, value: unknown, options?: SetOptions): Promise<void>;
    get<T = unknown>(key: string): Promise<T | null>;
    del(key: string): Promise<boolean>;
    expire(key: string, expiry: number): Promise<boolean>;
    ttl(key: string): Promise<number>;
    incr(key: string): Promise<number>;
    decr(key: string): Promise<number>;
    hset(key: string, field: string, value: unknown): Promise<boolean>;
    hget<T = unknown>(key: string, field: string): Promise<T | null>;
    hgetall<T = Record<string, unknown>>(key: string): Promise<T | null>;
    publish(channel: string, payload: unknown): Promise<void>;
    subscribe(channel: string, callback: SubscribeCallback): UnsubscribeFn;
}
//# sourceMappingURL=client.d.ts.map