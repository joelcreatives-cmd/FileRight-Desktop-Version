// Build-time orchestrator for the desktop bundle. Run via `npm run desktop:build`.
//
// Pipeline:
//   1. prisma generate           — regenerate the client (gitignored, not copied in)
//   2. next build                — emit .next/standalone/server.js (output:'standalone')
//   3. copy public + static      — standalone omits these; the server serves them if present
//   4. make-template-db          — build the empty schema DB (uses the node-ABI better-sqlite3)
//   5. swap native binary        — put an Electron-ABI better_sqlite3.node into the standalone copy
//
// Step 5 only touches the standalone copy, so the root better-sqlite3 stays
// node-ABI and `npm run dev` / make-template-db keep working afterwards.

import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { root, cli, node } from "./_tools.mjs";

const standalone = path.join(root, ".next", "standalone");

function copyDir(src, dest) {
  if (!fs.existsSync(src)) return;
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.cpSync(src, dest, { recursive: true });
  console.log(`  copied ${path.relative(root, src)} → ${path.relative(root, dest)}`);
}

function electronVersion() {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, "node_modules", "electron", "package.json"), "utf8"));
  return pkg.version;
}

/** Recursively collect every file named `name` under `dir`. */
function findFilesByName(dir, name, acc = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) findFilesByName(full, name, acc);
    else if (entry.name === name) acc.push(full);
  }
  return acc;
}

// Turbopack links each serverExternalPackage into .next/node_modules as a Windows
// JUNCTION pointing at this machine's node_modules — including a hash-named
// better-sqlite3-<hash> that `externalRequire` actually loads. Those junctions
// would be dangling (or carry the wrong-ABI binary) once packaged, so replace
// every symlink/junction under `dir` with a real, dereferenced copy.
function materializeJunctions(dir) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isSymbolicLink()) {
      const real = fs.realpathSync(full);
      const tmp = `${full}.real`;
      fs.cpSync(real, tmp, { recursive: true, dereference: true }); // copy first…
      try { fs.rmdirSync(full); } catch { fs.unlinkSync(full); } // …then drop the link only (never the target)
      fs.renameSync(tmp, full);
    } else if (entry.isDirectory()) {
      materializeJunctions(full);
    }
  }
}

// Make ALL of the standalone bundle's better-sqlite3 binaries Electron-ABI.
// Fetch one Electron-ABI binary (no C++ toolchain needed), materialize the
// Turbopack external junctions into real copies, then copy that binary over
// every better_sqlite3.node in the bundle.
function swapNativeBinaryForElectron() {
  const ev = electronVersion();
  const normalBs = path.join(standalone, "node_modules", "better-sqlite3");
  if (!fs.existsSync(normalBs)) {
    throw new Error(`better-sqlite3 was not traced into ${normalBs}. Check serverExternalPackages.`);
  }
  console.log(`\n• Rebuilding better-sqlite3 for Electron ${ev} (${process.arch}) …`);
  try {
    // prebuild-install drops the matching Electron-ABI prebuilt into build/Release.
    node(cli.prebuildInstall, ["-r", "electron", "-t", ev, "--arch", process.arch], { cwd: normalBs });
  } catch {
    console.warn("  prebuild-install (electron) unavailable — falling back to source rebuild …");
    node(cli.electronRebuild, ["-f", "-o", "better-sqlite3", "-v", ev, "-m", standalone]); // needs a C++ toolchain
  }
  const electronNode = path.join(normalBs, "build", "Release", "better_sqlite3.node");
  if (!fs.existsSync(electronNode)) throw new Error("Electron-ABI better_sqlite3.node was not produced.");

  console.log("  • Materializing Turbopack external junctions (so the bundle is self-contained) …");
  materializeJunctions(path.join(standalone, ".next", "node_modules"));

  const copies = findFilesByName(standalone, "better_sqlite3.node");
  for (const c of copies) {
    if (path.resolve(c) !== path.resolve(electronNode)) fs.copyFileSync(electronNode, c);
  }
  console.log(`  ✓ Electron-ABI binary applied to ${copies.length} better-sqlite3 copies`);
}

// The standalone server.js bakes the build-machine path into
// outputFileTracingRoot / turbopack.root. Once the bundle is relocated (into
// resources/standalone, then into the install dir) that path is wrong, so Next
// resolves traced externals relative to it incorrectly. Rebind both to the
// bundle's own location (__dirname) at runtime.
function patchStandaloneServer() {
  const f = path.join(standalone, "server.js");
  let s = fs.readFileSync(f, "utf8");
  if (s.includes("nextConfig.outputFileTracingRoot = __dirname")) return; // idempotent
  const anchor = "process.env.__NEXT_PRIVATE_STANDALONE_CONFIG = JSON.stringify(nextConfig)";
  const inject = [
    "// [desktop] Resolve traced externals relative to the running bundle, not the",
    "// build-machine path baked into outputFileTracingRoot/turbopack.root.",
    "nextConfig.outputFileTracingRoot = __dirname",
    "if (nextConfig.turbopack) nextConfig.turbopack.root = __dirname",
    anchor,
  ].join("\n");
  if (!s.includes(anchor)) throw new Error("Could not find the standalone config anchor in server.js to patch.");
  fs.writeFileSync(f, s.replace(anchor, inject));
  console.log("  ✓ patched server.js (bundle-relative external resolution)");
}

// Ensure the bundled English OCR model exists (download once if missing). This
// is the uncompressed traineddata Tesseract caches, so the app never hits a CDN.
async function ensureTessModel() {
  const model = path.join(root, "build-resources", "tesseract", "eng.traineddata");
  if (fs.existsSync(model)) return;
  fs.mkdirSync(path.dirname(model), { recursive: true });
  console.log("\n• Downloading eng.traineddata (offline OCR model) …");
  const res = await fetch("https://tessdata.projectnaptha.com/4.0.0/eng.traineddata.gz");
  if (!res.ok) throw new Error(`Failed to download tessdata: ${res.status}`);
  fs.writeFileSync(model, zlib.gunzipSync(Buffer.from(await res.arrayBuffer())));
}

// Tesseract's Node worker bare-requires `tesseract.js-core` + `wasm-feature-detect`
// at runtime (inside a worker_thread), which output-file-tracing misses. Copy them
// into the bundle's node_modules so OCR resolves them offline. The model itself is
// shipped via extraResources and located at runtime through FILERIGHT_TESSDATA_DIR.
function bundleTesseractRuntimeDeps() {
  for (const dep of ["tesseract.js-core", "wasm-feature-detect"]) {
    const src = path.join(root, "node_modules", dep);
    const dest = path.join(standalone, "node_modules", dep);
    if (!fs.existsSync(src)) throw new Error(`Missing ${dep} in node_modules — run npm install.`);
    fs.rmSync(dest, { recursive: true, force: true });
    fs.cpSync(src, dest, { recursive: true, dereference: true });
  }
  console.log("  ✓ bundled Tesseract runtime deps (tesseract.js-core, wasm-feature-detect)");
}

// --- Pipeline ---------------------------------------------------------------
// Next's standalone output copies the whole project root (outputFileTracingRoot),
// so a leftover dist/ (the prior Electron build, ~GBs) would be swept into the
// bundle and nested recursively on each rebuild. Remove it before tracing.
fs.rmSync(path.join(root, "dist"), { recursive: true, force: true });

await ensureTessModel();
node(cli.prisma, ["generate"]);

// Build the schema template BEFORE `next build`: the build prerenders server
// components that query Prisma, so it needs a database whose tables exist. We
// point it at a throwaway copy of the (empty) template — those queries then
// return no rows instead of failing with "table does not exist".
node(path.join(root, "scripts", "make-template-db.mjs"));
const buildDb = path.join(root, "build-resources", "_build.db");
fs.copyFileSync(path.join(root, "build-resources", "template.db"), buildDb);
try {
  node(cli.next, ["build"], { env: { DATABASE_URL: `file:${buildDb}` } });
} finally {
  for (const f of [buildDb, `${buildDb}-journal`, `${buildDb}-wal`, `${buildDb}-shm`]) {
    fs.rmSync(f, { force: true });
  }
}

console.log("\n• Copying static assets into the standalone bundle …");
copyDir(path.join(root, "public"), path.join(standalone, "public"));
copyDir(path.join(root, ".next", "static"), path.join(standalone, ".next", "static"));

console.log("\n• Bundling Tesseract runtime deps …");
bundleTesseractRuntimeDeps();

console.log("\n• Patching standalone server …");
patchStandaloneServer();

swapNativeBinaryForElectron();

console.log("\n✓ Desktop build complete. Run `npm run desktop:dist` to package the installer.");
