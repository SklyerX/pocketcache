import type { PocketCacheSubOptions, SubscribeCallback, UnsubscribeFn } from "./types";
export declare class PocketCacheSub {
    private readonly host;
    private readonly port;
    private readonly authKey;
    constructor(options: PocketCacheSubOptions);
    subscribe<T = unknown>(channel: string, callback: SubscribeCallback<T>): UnsubscribeFn;
    subscribeMany<T = unknown>(channels: string[], callback: SubscribeCallback<T>): UnsubscribeFn;
}
//# sourceMappingURL=client.d.ts.map