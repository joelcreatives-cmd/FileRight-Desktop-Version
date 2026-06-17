// Dev runner for the desktop shell. Run via `npm run desktop:dev`.
//
// Starts `next dev` against an isolated dev data dir (./.dev-data) and launches
// Electron pointed at it once the server is up. Fast iteration without packaging.

import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import net from "node:net";
import { root, cli, electronExe, node } from "./_tools.mjs";

const PORT = 3000;
const DEV_URL = `http://localhost:${PORT}`;
const dataDir = path.join(root, ".dev-data");
const dbPath = path.join(dataDir, "fileright.db");

function waitForPort(port, host, timeoutMs = 120000) {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    const attempt = () => {
      const s = net.connect(port, host);
      s.once("connect", () => { s.destroy(); resolve(); });
      s.once("error", () => {
        s.destroy();
        if (Date.now() - start > timeoutMs) reject(new Error("dev server did not start in time"));
        else setTimeout(attempt, 300);
      });
    };
    attempt();
  });
}

// 1. Ensure an isolated dev DB exists with the current schema.
fs.mkdirSync(dataDir, { recursive: true });
if (!fs.existsSync(dbPath)) {
  const template = path.join(root, "build-resources", "template.db");
  if (!fs.existsSync(template)) {
    console.log("• Building schema template for dev DB …");
    node(path.join(root, "scripts", "make-template-db.mjs"));
  }
  fs.copyFileSync(template, dbPath);
  console.log(`• Created dev DB → ${path.relative(root, dbPath)}`);
}

const env = {
  ...process.env,
  DATABASE_URL: `file:${dbPath}`,
  FILERIGHT_DATA_DIR: dataDir, // vault/rules/imports isolated under .dev-data too
  FILERIGHT_TESSDATA_DIR: path.join(root, "build-resources", "tesseract"), // offline OCR model
};

// 2. Start next dev (run the JS entry directly — avoids the .cmd spawn restriction).
const next = spawn(process.execPath, [cli.next, "dev"], { cwd: root, env, stdio: "inherit" });

// 3. Launch Electron once the dev server is reachable.
let electron = null;
let shuttingDown = false;
const shutdown = (code = 0) => {
  if (shuttingDown) return;
  shuttingDown = true;
  if (electron && !electron.killed) electron.kill();
  if (next && !next.killed) next.kill();
  process.exit(code);
};

waitForPort(PORT, "localhost")
  .then(() => {
    electron = spawn(electronExe, ["."], {
      cwd: root,
      env: { ...env, FILERIGHT_DEV_URL: DEV_URL },
      stdio: "inherit",
    });
    electron.on("exit", () => shutdown(0));
  })
  .catch((err) => {
    console.error(err.message);
    shutdown(1);
  });

process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));
next.on("exit", () => shutdown(0));
