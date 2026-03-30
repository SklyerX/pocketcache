#!/usr/bin/env node
"use strict";

const path = require("path");
const { spawnSync } = require("child_process");
const fs = require("fs");

const ext = process.platform === "win32" ? ".exe" : "";
const binaryPath = path.join(__dirname, `pocketcache-sub-bin${ext}`);

if (!fs.existsSync(binaryPath)) {
  console.error(
    "pocketcache-sub binary not found. Run `pnpm install` to download it, or build it from source at https://github.com/sklyerx/pocketcache"
  );
  process.exit(1);
}

const result = spawnSync(binaryPath, process.argv.slice(2), { stdio: "inherit" });
process.exit(result.status ?? 1);
