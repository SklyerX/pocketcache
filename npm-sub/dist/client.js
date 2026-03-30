"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.PocketCacheSub = void 0;
const http_1 = __importDefault(require("http"));
class PocketCacheSub {
    host;
    port;
    authKey;
    constructor(options) {
        this.host = options.host ?? "localhost";
        this.port = options.port ?? 8287;
        this.authKey = options.authKey;
    }
    subscribe(channel, callback) {
        const url = new URL(`/subscribe/${encodeURIComponent(channel)}`, `http://${this.host}:${this.port}`);
        const req = http_1.default.get(url.toString(), { headers: { "X-Server-Key": this.authKey }, agent: false }, (res) => {
            let buffer = "";
            res.setEncoding("utf8");
            res.on("data", (chunk) => {
                buffer += chunk;
                const lines = buffer.split("\n");
                buffer = lines.pop() ?? "";
                for (const line of lines) {
                    if (!line.startsWith("data: "))
                        continue;
                    try {
                        const data = JSON.parse(line.slice(6));
                        callback({ channel, data });
                    }
                    catch {
                        // ignore malformed frames
                    }
                }
            });
        });
        req.on("error", () => {
            // connection dropped — let caller decide whether to re-subscribe
        });
        return () => req.destroy();
    }
    subscribeMany(channels, callback) {
        const unsubs = channels.map((ch) => this.subscribe(ch, callback));
        return () => unsubs.forEach((fn) => fn());
    }
}
exports.PocketCacheSub = PocketCacheSub;
//# sourceMappingURL=client.js.map