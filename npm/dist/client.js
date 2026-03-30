"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.PocketCache = void 0;
const http_1 = __importDefault(require("http"));
const path_1 = __importDefault(require("path"));
const fs_1 = __importDefault(require("fs"));
const child_process_1 = require("child_process");
const BINARY_EXT = process.platform === "win32" ? ".exe" : "";
const BINARY_PATH = path_1.default.join(__dirname, "..", "bin", `pocketcache-bin${BINARY_EXT}`);
class PocketCache {
    authKey;
    host;
    _port;
    _isActive = false;
    child = null;
    constructor(options) {
        this.host = options.host ?? "localhost";
        this._port = options.port ?? 8287;
        this.authKey = options.authKey;
    }
    get isActive() {
        return this._isActive;
    }
    get port() {
        return this._port;
    }
    get baseUrl() {
        return `http://${this.host}:${this._port}`;
    }
    spawn(options) {
        return new Promise((resolve, reject) => {
            if (this._isActive) {
                resolve();
                return;
            }
            if (!fs_1.default.existsSync(BINARY_PATH)) {
                reject(new Error(`pocketcache binary not found at ${BINARY_PATH}. Run \`pnpm install\` to download it.`));
                return;
            }
            const args = [
                `--authkey=${this.authKey}`,
                `--port=${options?.port ?? this._port}`,
            ];
            if (options?.persist) {
                args.push("--persist");
            }
            const child = (0, child_process_1.spawn)(BINARY_PATH, args, {
                stdio: ["ignore", "pipe", "pipe"],
            });
            this.child = child;
            let settled = false;
            const fail = (err) => {
                if (settled)
                    return;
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
            child.stderr?.on("data", (chunk) => {
                if (!settled) {
                    fail(new Error(`pocketcache stderr: ${chunk.toString().trim()}`));
                }
            });
            child.stdout?.on("data", (chunk) => {
                if (settled)
                    return;
                const text = chunk.toString();
                const portMatch = text.match(/ACTIVE_PORT=(\d+)/);
                if (!portMatch)
                    return;
                this._port = parseInt(portMatch[1], 10);
                // ACTIVE_PORT is printed before app.Listen() — poll until the HTTP
                // server is actually accepting connections before resolving.
                this.waitForReady(child)
                    .then(() => {
                    if (settled)
                        return;
                    settled = true;
                    this._isActive = true;
                    resolve();
                })
                    .catch(fail);
            });
        });
    }
    waitForReady(child) {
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
                    }
                    else {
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
    stop() {
        this.child?.kill();
        this._isActive = false;
        this.child = null;
    }
    assertActive() {
        if (!this._isActive) {
            throw new Error("pocketcache is not active. Call spawn() and await it before using the client.");
        }
    }
    async request(method, path, body) {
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
        if (!contentType.includes("application/json"))
            return undefined;
        const text = await res.text();
        return text ? JSON.parse(text) : undefined;
    }
    async set(key, value, options) {
        await this.request("POST", "/set", {
            key,
            value,
            expiry: options?.expiry ?? 0,
        });
    }
    async get(key) {
        try {
            const res = await this.request("GET", `/get/${encodeURIComponent(key)}`);
            return res.data;
        }
        catch (err) {
            if (err instanceof Error && err.message.includes("404"))
                return null;
            throw err;
        }
    }
    async del(key) {
        const res = await this.request("DELETE", `/del/${encodeURIComponent(key)}`);
        return res.existed;
    }
    async expire(key, expiry) {
        const res = await this.request("POST", `/expire/${encodeURIComponent(key)}`, { expiry });
        return res.data.existed;
    }
    async ttl(key) {
        const res = await this.request("GET", `/ttl/${encodeURIComponent(key)}`);
        return res.data.ttl;
    }
    async incr(key) {
        const res = await this.request("POST", `/incr/${encodeURIComponent(key)}`);
        return res.data.value;
    }
    async decr(key) {
        const res = await this.request("POST", `/decr/${encodeURIComponent(key)}`);
        return res.data.value;
    }
    async hset(key, field, value) {
        const res = await this.request("POST", `/hset/${encodeURIComponent(key)}`, { field, value });
        return res.data.exists;
    }
    async hget(key, field) {
        const res = await this.request("GET", `/hget/${encodeURIComponent(key)}/${encodeURIComponent(field)}`);
        return res.data ?? null;
    }
    async hgetall(key) {
        const res = await this.request("GET", `/hgetall/${encodeURIComponent(key)}`);
        return res.data ?? null;
    }
    async publish(channel, payload) {
        await this.request("POST", `/publish/${encodeURIComponent(channel)}`, { payload });
    }
    subscribe(channel, callback) {
        this.assertActive();
        const url = new URL(`/subscribe/${encodeURIComponent(channel)}`, this.baseUrl);
        const req = http_1.default.get(url.toString(), { headers: { "X-Server-Key": this.authKey }, agent: false }, (res) => {
            let buffer = "";
            res.setEncoding("utf8");
            res.on("data", (chunk) => {
                buffer += chunk;
                const lines = buffer.split("\n");
                buffer = lines.pop() ?? "";
                for (const line of lines) {
                    if (line.startsWith("data: ")) {
                        try {
                            callback(JSON.parse(line.slice(6)));
                        }
                        catch {
                            // ignore malformed frames
                        }
                    }
                }
            });
        });
        return () => req.destroy();
    }
}
exports.PocketCache = PocketCache;
//# sourceMappingURL=client.js.map