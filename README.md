# pocketcache

A fast, lightweight in-memory cache server written in Go — with a Node.js client that can spawn and talk to it directly from your JavaScript/TypeScript project.

Think Redis, but embedded in your project with zero infrastructure setup.

---

## Features

- **Key-value store** — set, get, delete with optional TTL
- **Hash maps** — hset, hget, hgetall
- **Counters** — atomic incr / decr
- **Pub/sub** — real-time event streaming over SSE
- **Optional persistence** — SQLite-backed storage that survives restarts
- **Auth** — every request requires a server key
- **Two npm packages** — full client (`pocketcache`) and lightweight subscriber-only client (`pocketcache-sub`)

---

## Packages

| Package | Description |
|---|---|
| [`pocketcache`](./npm) | Spawns the server, full client API |
| [`pocketcache-sub`](./npm-sub) | Lightweight SSE subscriber only |

---

## Quick start

### Install

```bash
npm install pocketcache
# or
pnpm add pocketcache
```

The postinstall script automatically downloads the correct binary for your platform.

### Spawn and use

```ts
import { PocketCache } from "pocketcache";

const cache = new PocketCache({ authKey: "my-secret", port: 8287 });

await cache.spawn();

// Key-value
await cache.set("user:1", { name: "alice" });
const user = await cache.get("user:1");

// With TTL (seconds)
await cache.set("session:abc", "token", { expiry: 3600 });
const ttl = await cache.ttl("session:abc");

// Delete
const existed = await cache.del("session:abc");

// Counters
await cache.incr("page:views");
await cache.decr("items:stock");

// Hash maps
await cache.hset("config", "theme", "dark");
const theme = await cache.hget("config", "theme");
const all = await cache.hgetall("config");

// Pub/sub
const unsub = cache.subscribe("events", (data) => {
  console.log("received:", data);
});

await cache.publish("events", { type: "user.login", id: 42 });

// Cleanup
unsub();
cache.stop();
```

---

## API

### `new PocketCache(options)`

| Option | Type | Default | Description |
|---|---|---|---|
| `authKey` | `string` | required | Key sent as `X-Server-Key` on every request |
| `host` | `string` | `"localhost"` | Host to connect to |
| `port` | `number` | `8287` | Port to connect to |

### `cache.spawn(options?)`

Starts the pocketcache binary and waits until the HTTP server is ready. Resolves once the server accepts connections.

| Option | Type | Default | Description |
|---|---|---|---|
| `port` | `number` | constructor port | Override the port at spawn time |
| `persist` | `boolean` | `false` | Enable SQLite persistence |

```ts
await cache.spawn({ port: 9000, persist: true });
```

### `cache.stop()`

Kills the server process.

### `cache.isActive`

`true` after a successful `spawn()`, `false` after `stop()` or if the process exits. All methods throw if `isActive` is `false`.

### `cache.port`

The port the server is actually listening on (resolved from the binary's stdout after spawn).

---

### Key-value

```ts
await cache.set(key, value, options?)   // options: { expiry?: number } (seconds)
await cache.get(key)                    // null if missing or expired
await cache.del(key)                    // returns true if key existed
await cache.expire(key, seconds)        // returns true if key existed
await cache.ttl(key)                    // -1 = no expiry, -2 = missing/expired
```

### Counters

```ts
await cache.incr(key)   // returns new value (starts at 1 if key is new)
await cache.decr(key)   // returns new value
```

### Hash maps

```ts
await cache.hset(key, field, value)     // returns true if field already existed
await cache.hget(key, field)            // null if missing
await cache.hgetall(key)                // null if key missing
```

### Pub/sub

```ts
const unsub = cache.subscribe(channel, callback)
// callback receives the published payload directly

await cache.publish(channel, payload)
// payload can be any JSON-serialisable value

unsub()   // disconnect
```

---

## Subscriber-only package

If you only need to listen to events — without the full server or store API — install the lighter `pocketcache-sub` package instead.

```bash
pnpm add pocketcache-sub
```

```ts
import { PocketCacheSub } from "pocketcache-sub";

const sub = new PocketCacheSub({ authKey: "my-secret", port: 8287 });

// Single channel
const unsub = sub.subscribe("orders", (event) => {
  console.log(event.channel); // "orders"
  console.log(event.data);    // parsed payload
});

// Multiple channels with one callback
const unsubAll = sub.subscribeMany(["orders", "inventory"], (event) => {
  console.log(`[${event.channel}]`, event.data);
});

unsubAll();
```

The callback receives a `SubscribeEvent<T>` — `{ channel: string, data: T }` — so you always know which channel the message came from.

`pocketcache-sub` has no `spawn()` method. It connects to an already-running pocketcache instance.

---

## CLI

Both packages expose a CLI binary.

```bash
# Start a server
pocketcache --authkey=my-secret --port=8287 --persist

# Connect a subscriber
pocketcache-sub --authkey=my-secret --port=8287 --channels=orders,inventory
```

---

## Persistence

Pass `persist: true` to `spawn()` (or `--persist` to the CLI) to enable SQLite-backed storage. The database is written to `./pocketcache.db` in the working directory of the server process.

```ts
await cache.spawn({ persist: true });
```

Keys set before a restart are automatically reloaded on the next start.

---

## Auth

Every HTTP request to the server requires the `X-Server-Key` header to match the `--authkey` the server was started with. Requests without it return `401 Unauthorized`.

---

## Building from source

```bash
cd server
go build -o pocketcache .
go build -o pocketcache-sub ./cmd/sub
```

---

## License

MIT
