import "server-only";
import path from "node:path";

/**
 * Base directory for user-writable data (the SQLite DB lives next to it, and the
 * `vault/`, `rules/`, `imports/` subfolders hang off it).
 *
 * - **Desktop (Electron):** the main process sets `FILERIGHT_DATA_DIR` to the
 *   per-user `userData` directory (e.g. `%APPDATA%/FileRight`), because the
 *   install directory is read-only. Everything then lives directly under it
 *   (`<userData>/vault`, `<userData>/rules`, ...).
 * - **Web / dev:** the env var is unset, so we fall back to `<cwd>/data` —
 *   exactly the layout the app used before, keeping `npm run dev` unchanged.
 */
export function dataDir(): string {
  const override = process.env.FILERIGHT_DATA_DIR;
  return override
    ? path.resolve(override)
    : path.resolve(process.cwd(), "data");
}

/**
 * True when running inside the packaged desktop app, where bundling-time-only
 * tooling (the `prisma/seed.ts` script, `tsx`, the Prisma CLI) is not present.
 * Set by the Electron main process for production builds only.
 */
export function isPackagedDesktop(): boolean {
  return process.env.FILERIGHT_PACKAGED === "1";
}
