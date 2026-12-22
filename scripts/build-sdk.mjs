#!/usr/bin/env node
/**
 * Builds `@fxbot/sdk` into compiled ESM (`packages/sdk/dist/`) + compiled bundled
 * `permissions` plugin (`packages/sdk/dist/plugins/permissions/`), and stages a
 * publish-ready `@iammrduncan/fxbot-sdk` package in `packages/sdk/dist-pkg/`.
 */
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SDK_DIR = join(ROOT, "packages", "sdk");
const DIST_DIR = join(SDK_DIR, "dist");
const PKG_OUT = join(SDK_DIR, "dist-pkg");
const TSC_BIN = join(ROOT, "node_modules", ".bin", "tsc");

rmSync(DIST_DIR, { recursive: true, force: true });
rmSync(PKG_OUT, { recursive: true, force: true });

// 1. Compile SDK TypeScript -> ESM JS + .d.ts
execFileSync(TSC_BIN, ["-p", join(SDK_DIR, "tsconfig.build.json")], {
  cwd: ROOT,
  stdio: "inherit",
});

// 2. Copy SQL migrations and JSON registries required at runtime
const srcDir = join(SDK_DIR, "src");
cpSync(join(srcDir, "migrations"), join(DIST_DIR, "migrations"), { recursive: true });
for (const entry of readdirSync(srcDir)) {
  if (entry.endsWith(".json")) {
    cpSync(join(srcDir, entry), join(DIST_DIR, entry));
  }
}

// 3. Strip types from bundled `plugins/permissions` server.ts -> server.js (Node 22 disallows .ts in node_modules;
//    `npm run typecheck` already validates `plugins/permissions/fxbot/server.ts` with `tsc -p plugins/tsconfig.json`).
const permSrc = join(ROOT, "plugins", "permissions");
const permDst = join(DIST_DIR, "plugins", "permissions");
mkdirSync(join(permDst, "fxbot"), { recursive: true });
const permServerTs = readFileSync(join(permSrc, "fxbot", "server.ts"), "utf8");
const permServerJs = stripTypeScriptTypes(permServerTs, { mode: "strip" });
writeFileSync(join(permDst, "fxbot", "server.js"), permServerJs, "utf8");
if (existsSync(join(permSrc, "fxbot", "migrations"))) {
  cpSync(join(permSrc, "fxbot", "migrations"), join(permDst, "fxbot", "migrations"), {
    recursive: true,
  });
}
if (existsSync(join(permSrc, "fxbot", "page.js"))) {
  cpSync(join(permSrc, "fxbot", "page.js"), join(permDst, "fxbot", "page.js"));
}
const permManifest = JSON.parse(readFileSync(join(permSrc, "plugin.json"), "utf8"));
if (permManifest.extensions?.["sh.fxbot"]?.server === "./fxbot/server.ts") {
  permManifest.extensions["sh.fxbot"].server = "./fxbot/server.js";
}
writeFileSync(join(permDst, "plugin.json"), `${JSON.stringify(permManifest, null, 2)}\n`, "utf8");

// 4. Stage publishable `@iammrduncan/fxbot-sdk` package in `packages/sdk/dist-pkg/`
const rootPkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
const sdkPkg = JSON.parse(readFileSync(join(SDK_DIR, "package.json"), "utf8"));
const publishVersion = process.env.FXBOT_SDK_VERSION?.trim() || "0.18.0";

mkdirSync(PKG_OUT, { recursive: true });
cpSync(DIST_DIR, join(PKG_OUT, "dist"), { recursive: true });
if (existsSync(join(SDK_DIR, "README.md"))) {
  cpSync(join(SDK_DIR, "README.md"), join(PKG_OUT, "README.md"));
}
if (existsSync(join(ROOT, "LICENSE"))) {
  cpSync(join(ROOT, "LICENSE"), join(PKG_OUT, "LICENSE"));
}

const publishPkg = {
  name: "@iammrduncan/fxbot-sdk",
  version: publishVersion,
  description: "fxbot agent runtime SDK for embedding bots, durable sessions, memories, and permissions in Node.js apps.",
  license: "Apache-2.0",
  type: "module",
  repository: {
    type: "git",
    url: "git+https://github.com/iammrduncan/fxbot.git",
  },
  engines: rootPkg.engines,
  files: ["dist", "README.md", "LICENSE"],
  publishConfig: {
    access: "public",
  },
  exports: {
    ".": {
      types: "./dist/index.d.ts",
      default: "./dist/index.js",
    },
    "./client": {
      types: "./dist/client.d.ts",
      default: "./dist/client.js",
    },
    "./plugins/permissions": "./dist/plugins/permissions/plugin.json",
  },
  dependencies: sdkPkg.dependencies,
};

writeFileSync(join(PKG_OUT, "package.json"), `${JSON.stringify(publishPkg, null, 2)}\n`, "utf8");
console.log(`build-sdk: built @iammrduncan/fxbot-sdk@${publishVersion} -> ${PKG_OUT}`);
