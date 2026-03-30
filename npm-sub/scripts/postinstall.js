#!/usr/bin/env node
"use strict";

const https = require("https");
const fs = require("fs");
const path = require("path");

const VERSION = require("../package.json").version;
const BIN_DIR = path.join(__dirname, "..", "bin");
const REPO = "sklyerx/pocketcache";

const PLATFORM_MAP = {
  darwin: "darwin",
  linux: "linux",
  win32: "windows",
};

const ARCH_MAP = {
  x64: "amd64",
  arm64: "arm64",
};

function getBinaryName() {
  const platform = PLATFORM_MAP[process.platform];
  const arch = ARCH_MAP[process.arch];

  if (!platform) throw new Error(`Unsupported platform: ${process.platform}`);
  if (!arch) throw new Error(`Unsupported architecture: ${process.arch}`);

  const ext = platform === "windows" ? ".exe" : "";
  return `pocketcache-sub-${platform}-${arch}${ext}`;
}

function download(url, dest) {
  return new Promise((resolve, reject) => {
    const file = fs.createWriteStream(dest);

    const req = (u) =>
      https.get(u, { headers: { "User-Agent": "pocketcache-sub-installer" } }, (res) => {
        if (res.statusCode === 301 || res.statusCode === 302) {
          req(res.headers.location);
          return;
        }
        if (res.statusCode !== 200) {
          reject(new Error(`Download failed: HTTP ${res.statusCode} from ${u}`));
          return;
        }
        res.pipe(file);
        file.on("finish", () => file.close(resolve));
        file.on("error", reject);
      });

    req(url).on("error", reject);
  });
}

async function main() {
  const binaryName = getBinaryName();
  const destPath = path.join(BIN_DIR, "pocketcache-sub-bin" + (process.platform === "win32" ? ".exe" : ""));
  const url = `https://github.com/${REPO}/releases/download/v${VERSION}/${binaryName}`;

  if (!fs.existsSync(BIN_DIR)) {
    fs.mkdirSync(BIN_DIR, { recursive: true });
  }

  if (fs.existsSync(destPath)) {
    return;
  }

  console.log(`Downloading pocketcache-sub v${VERSION} for ${process.platform}/${process.arch}...`);

  try {
    await download(url, destPath);

    if (process.platform !== "win32") {
      fs.chmodSync(destPath, 0o755);
    }

    console.log("pocketcache-sub binary installed.");
  } catch (err) {
    console.warn(`Warning: Could not download pocketcache-sub binary: ${err.message}`);
    console.warn("The TypeScript client will still work without it.");
    console.warn("To use the CLI, build it manually from https://github.com/sklyerx/pocketcache");
  }
}

main();
