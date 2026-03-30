// Run after `pnpm build`:  node test.js
"use strict";

const { PocketCache } = require("./dist/index.js");

const PASS = "\x1b[32m✓\x1b[0m";
const FAIL = "\x1b[31m✗\x1b[0m";
const DIM = "\x1b[2m";
const RESET = "\x1b[0m";

let passed = 0;
let failed = 0;

function assert(label, condition, extra = "") {
  if (condition) {
    console.log(`  ${PASS} ${label}`);
    passed++;
  } else {
    console.log(
      `  ${FAIL} ${label}${extra ? `  ${DIM}(${extra})${RESET}` : ""}`,
    );
    failed++;
  }
}

function section(name) {
  console.log(`\n${name}`);
}

async function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function run() {
  const client = new PocketCache({ authKey: "test-secret", port: 9999 });

  // ── Spawn ────────────────────────────────────────────────────────────────
  section("spawn");
  await client.spawn({ port: 9999, persist: true });
  assert("isActive after spawn", client.isActive);
  assert("port resolved from stdout", client.port === 9999);

  // ── set / get ────────────────────────────────────────────────────────────
  section("set / get");
  await client.set("name", "pocketcache");
  const name = await client.get("name");
  assert(
    "get string value",
    name === "pocketcache",
    `got ${JSON.stringify(name)}`,
  );

  await client.set("obj", { x: 1, y: 2 });
  const obj = await client.get("obj");
  assert(
    "get object value",
    obj?.x === 1 && obj?.y === 2,
    `got ${JSON.stringify(obj)}`,
  );

  const missing = await client.get("does-not-exist");
  assert(
    "get missing key returns null",
    missing === null,
    `got ${JSON.stringify(missing)}`,
  );

  // ── del ──────────────────────────────────────────────────────────────────
  section("del");
  await client.set("to-delete", "bye");
  const existed = await client.del("to-delete");
  assert(
    "del returns true for existing key",
    existed === true,
    `got ${existed}`,
  );

  const gone = await client.get("to-delete");
  assert("key is gone after del", gone === null, `got ${JSON.stringify(gone)}`);

  const ghost = await client.del("never-existed");
  assert("del returns false for missing key", ghost === false, `got ${ghost}`);

  // ── expire / ttl ─────────────────────────────────────────────────────────
  section("expire / ttl");
  await client.set("temp", "value");
  const expireOk = await client.expire("temp", 5);
  assert("expire returns true for existing key", expireOk === true, `got ${expireOk}`);
  const ttl = await client.ttl("temp");
  assert(
    "ttl is within expected range after expire",
    ttl > 0 && ttl <= 5,
    `got ${ttl}`,
  );

  await client.set("no-expiry", "forever");
  const noExpTtl = await client.ttl("no-expiry");
  assert(
    "ttl is -1 for key with no expiry",
    noExpTtl === -1,
    `got ${noExpTtl}`,
  );

  const missingTtl = await client.ttl("ghost-key");
  assert("ttl is -2 for missing key", missingTtl === -2, `got ${missingTtl}`);

  // ── set with expiry ───────────────────────────────────────────────────────
  section("set with expiry");
  await client.set("short-lived", "gone-soon", { expiry: 1 });
  const before = await client.get("short-lived");
  assert(
    "key exists before expiry",
    before === "gone-soon",
    `got ${JSON.stringify(before)}`,
  );
  await sleep(1200);
  const after = await client.get("short-lived");
  assert(
    "key is gone after expiry",
    after === null,
    `got ${JSON.stringify(after)}`,
  );

  // ── incr / decr ───────────────────────────────────────────────────────────
  section("incr / decr");
  const v1 = await client.incr("counter");
  assert("incr on new key starts at 1", v1 === 1, `got ${v1}`);

  const v2 = await client.incr("counter");
  assert("incr increments to 2", v2 === 2, `got ${v2}`);

  const v3 = await client.decr("counter");
  assert("decr decrements to 1", v3 === 1, `got ${v3}`);

  // ── hset / hget / hgetall ─────────────────────────────────────────────────
  section("hset / hget / hgetall");
  const fieldExisted = await client.hset("user:1", "name", "alice");
  assert(
    "hset returns false for new field",
    fieldExisted === false,
    `got ${fieldExisted}`,
  );

  const fieldExisted2 = await client.hset("user:1", "name", "alice-updated");
  assert(
    "hset returns true for existing field",
    fieldExisted2 === true,
    `got ${fieldExisted2}`,
  );

  await client.hset("user:1", "age", 30);

  const hname = await client.hget("user:1", "name");
  assert(
    "hget returns field value",
    hname === "alice-updated",
    `got ${JSON.stringify(hname)}`,
  );

  const all = await client.hgetall("user:1");
  assert(
    "hgetall returns all fields",
    all?.name === "alice-updated" && all?.age === 30,
    `got ${JSON.stringify(all)}`,
  );

  const noHash = await client.hgetall("no-such-hash");
  assert(
    "hgetall returns null for missing key",
    noHash === null,
    `got ${JSON.stringify(noHash)}`,
  );

  // ── publish / subscribe ───────────────────────────────────────────────────
  section("publish / subscribe");
  const received = [];
  const unsub = client.subscribe("updates", (event) => received.push(event));

  await sleep(300); // give SSE connection time to establish
  await client.publish("updates", { msg: "hello" });
  await client.publish("updates", { msg: "world" });
  await sleep(500);

  unsub();
  assert(
    "received 2 messages",
    received.length === 2,
    `got ${received.length}`,
  );
  assert(
    "first message payload matches",
    received[0]?.payload?.msg === "hello",
    `got ${JSON.stringify(received[0])}`,
  );
  assert(
    "second message payload matches",
    received[1]?.payload?.msg === "world",
    `got ${JSON.stringify(received[1])}`,
  );

  // ── assertActive guard ────────────────────────────────────────────────────
  section("assertActive guard");
  const other = new PocketCache({ authKey: "x" });
  let threw = false;
  try {
    await other.get("key");
  } catch (e) {
    threw = true;
  }
  assert("methods throw before spawn()", threw);

  // ── stop ──────────────────────────────────────────────────────────────────
  section("stop");
  client.stop();
  assert("isActive is false after stop", !client.isActive);

  // ── summary ───────────────────────────────────────────────────────────────
  const total = passed + failed;
  console.log(
    `\n${passed}/${total} passed${failed > 0 ? `  \x1b[31m(${failed} failed)\x1b[0m` : "  \x1b[32m(all good)\x1b[0m"}\n`,
  );
  process.exit(failed > 0 ? 1 : 0);
}

run().catch((err) => {
  console.error("\x1b[31mUnhandled error:\x1b[0m", err.message);
  process.exit(1);
});
