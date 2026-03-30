export interface PocketCacheOptions {
    host?: string;
    port?: number;
    authKey: string;
}
export interface SetOptions {
    expiry?: number;
}
export interface GetResponse<T = unknown> {
    data: T;
}
export interface DelResponse {
    existed: boolean;
}
export interface ExpireResponse {
    data: {
        existed: boolean;
    };
}
export interface TtlResponse {
    data: {
        ttl: number;
    };
}
export interface IncrDecrResponse {
    data: {
        value: number;
    };
}
export interface HSetResponse {
    data: {
        exists: boolean;
    };
}
export interface PublishResponse {
    data: string;
}
export interface SpawnOptions {
    port?: number;
    persist?: boolean;
}
export type SubscribeCallback = (payload: unknown) => void;
export type UnsubscribeFn = () => void;
//# sourceMappingURL=types.d.ts.map