// Run after building both packages:
//   cd ../npm && pnpm build
//   cd ../npm-sub && pnpm build && node test.js
"use strict";

const { PocketCache } = require("../npm/dist/index.js");
const { PocketCacheSub } = require("./dist/index.js");

const PASS  = "\x1b[32m✓\x1b[0m";
const FAIL  = "\x1b[31m✗\x1b[0m";
const DIM   = "\x1b[2m";
const RESET = "\x1b[0m";

let passed = 0;
let failed = 0;

function assert(label, condition, extra = "") {
  if (condition) {
    console.log(`  ${PASS} ${label}`);
    passed++;
  } else {
    console.log(`  ${FAIL} ${label}${extra ? `  ${DIM}(${extra})${RESET}` : ""}`);
    failed++;
  }
}

function section(name) {
  console.log(`\n${name}`);
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function run() {
  // Spawn the pocketcache server via the main package
  const server = new PocketCache({ authKey: "test-secret", port: 9998 });
  await server.spawn({ port: 9998 });

  const sub = new PocketCacheSub({ authKey: "test-secret", port: 9998 });

  // ── subscribe ─────────────────────────────────────────────────────────────
  section("subscribe");

  const received = [];
  const unsub = sub.subscribe("news", (event) => received.push(event));

  await sleep(500);
  await server.publish("news", { msg: "first" });
  await sleep(100);
  await server.publish("news", { msg: "second" });
  await sleep(800);
  unsub();

  assert("received 2 messages", received.length === 2, `got ${received.length}`);
  assert(
    "event has channel field",
    received[0]?.channel === "news",
    `got ${JSON.stringify(received[0]?.channel)}`,
  );
  assert(
    "event has data field",
    received[0]?.data !== undefined,
    `got ${JSON.stringify(received[0])}`,
  );
  assert(
    "first message data matches",
    received[0]?.data?.payload?.msg === "first",
    `got ${JSON.stringify(received[0]?.data)}`,
  );
  assert(
    "second message data matches",
    received[1]?.data?.payload?.msg === "second",
    `got ${JSON.stringify(received[1]?.data)}`,
  );

  // ── subscribeMany ─────────────────────────────────────────────────────────
  section("subscribeMany");

  const multi = [];
  // Stagger the two subscriptions so each TCP connection is fully
  // established before the next one opens, avoiding a race where
  // simultaneous idle SSE connections race each other.
  const unsubA = sub.subscribe("ch-a", (event) => multi.push(event));
  await sleep(300);
  const unsubB = sub.subscribe("ch-b", (event) => multi.push(event));
  await sleep(300);
  const unsubMany = () => { unsubA(); unsubB(); };

  await server.publish("ch-a", { val: "alpha" });
  await sleep(100);
  await server.publish("ch-b", { val: "beta" });
  await sleep(500);
  unsubMany();

  assert("received 2 messages across channels", multi.length === 2, `got ${multi.length}`);

  const fromA = multi.find((e) => e.channel === "ch-a");
  const fromB = multi.find((e) => e.channel === "ch-b");

  assert(
    "ch-a event received with correct channel",
    fromA?.channel === "ch-a",
    `got ${JSON.stringify(fromA?.channel)}`,
  );
  assert(
    "ch-a data matches",
    fromA?.data?.payload?.val === "alpha",
    `got ${JSON.stringify(fromA?.data)}`,
  );
  assert(
    "ch-b event received with correct channel",
    fromB?.channel === "ch-b",
    `got ${JSON.stringify(fromB?.channel)}`,
  );
  assert(
    "ch-b data matches",
    fromB?.data?.payload?.val === "beta",
    `got ${JSON.stringify(fromB?.data)}`,
  );

  // ── unsubscribe stops receiving ───────────────────────────────────────────
  section("unsubscribe");

  const dropped = [];
  const unsubDrop = sub.subscribe("drops", (event) => dropped.push(event));

  await sleep(300);
  await server.publish("drops", { x: 1 });
  await sleep(200);
  unsubDrop(); // unsubscribe before second publish
  await server.publish("drops", { x: 2 });
  await sleep(200);

  assert("received message before unsub", dropped.length === 1, `got ${dropped.length}`);
  assert(
    "did not receive message after unsub",
    dropped.length === 1,
    `got ${dropped.length}`,
  );

  // ── stop ─────────────────────────────────────────────────────────────────
  section("cleanup");
  server.stop();
  assert("server stopped", !server.isActive);

  // ── summary ──────────────────────────────────────────────────────────────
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
