export interface PocketCacheSubOptions {
    host?: string;
    port?: number;
    authKey: string;
}
export interface SubscribeEvent<T = unknown> {
    channel: string;
    data: T;
}
export type SubscribeCallback<T = unknown> = (event: SubscribeEvent<T>) => void;
export type UnsubscribeFn = () => void;
//# sourceMappingURL=types.d.ts.map