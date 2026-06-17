// Shared helpers for the desktop build/dev scripts.
//
// We invoke each tool's JS entry point with the current Node binary rather than
// going through `npx`/`.cmd` shims. Node 24 refuses to spawn `.cmd`/`.bat` files
// without `shell: true`, and shell mode would mangle our install path (it
// contains a space). Running the JS entry directly avoids both problems.

import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const nm = (...p) => path.join(root, "node_modules", ...p);

/** JS entry points for the CLIs we drive. */
export const cli = {
  prisma: nm("prisma", "build", "index.js"),
  next: nm("next", "dist", "bin", "next"),
  electronRebuild: nm("@electron", "rebuild", "lib", "cli.js"),
  prebuildInstall: nm("prebuild-install", "bin.js"),
  electronBuilder: nm("electron-builder", "cli.js"),
};

/** Path to the Electron executable (used to launch the shell in dev). */
export const electronExe =
  process.platform === "win32"
    ? nm("electron", "dist", "electron.exe")
    : nm("electron", "dist", "electron");

/** Run a Node CLI's JS entry synchronously, inheriting stdio. Throws on failure. */
export function node(jsEntry, args = [], opts = {}) {
  console.log(`\n$ node ${path.relative(root, jsEntry)} ${args.join(" ")}`);
  execFileSync(process.execPath, [jsEntry, ...args], {
    cwd: opts.cwd || root,
    stdio: "inherit",
    env: { ...process.env, ...(opts.env || {}) },
  });
}
