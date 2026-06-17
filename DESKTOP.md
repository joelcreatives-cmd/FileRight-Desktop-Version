# FileRight — Desktop App

This is the **desktop (Electron) edition** of FileRight. It wraps the existing
Next.js 16 app in an Electron shell: the Next.js production server (standalone
output) runs in the background on a private `127.0.0.1` port, and an Electron
window points at it. All data stays local — the SQLite database and uploaded
files live in your per-user app-data folder.

## Quick start (development)

```bash
npm install
npm run desktop:dev      # next dev + Electron window, isolated ./.dev-data DB
```

`desktop:dev` runs the normal Next dev server and opens it inside the Electron
shell. Data goes to `./.dev-data/` so it never touches a real database.

You can still run the plain web app with `npm run dev` (http://localhost:3000).

## Build & package the installer

```bash
npm run desktop:dist     # → dist/FileRight-Setup-<version>.exe (NSIS installer)
```

What `desktop:dist` does (`scripts/build-desktop.mjs`):

1. `prisma generate` — regenerate the client into `app/generated/prisma`.
2. `make-template-db` — build `build-resources/template.db`, an **empty** SQLite
   DB whose schema is generated straight from `prisma/schema.prisma`
   (`prisma migrate diff --from-empty --to-schema`).
3. `next build` — produce `.next/standalone/server.js` (`output: "standalone"`).
   The build runs against a throwaway copy of the template DB so prerendered
   server components can query an empty schema instead of failing.
4. Copy `public/` + `.next/static/` into the standalone bundle.
5. Patch `.next/standalone/server.js` so traced externals resolve relative to the
   running bundle (`__dirname`) rather than the build-machine path baked into
   `outputFileTracingRoot`.
6. Make `better-sqlite3` Electron-ABI: fetch the Electron prebuilt with
   `prebuild-install`, **materialize** Turbopack's external junctions in
   `.next/node_modules` into real copies, then drop the Electron-ABI binary into
   every `better_sqlite3.node` in the bundle.
7. `electron-builder --win nsis` — package the NSIS installer.

`npm run desktop:pack` does the same build but produces an unpacked app in
`dist/win-unpacked/` (no installer) for quick testing.

## Runtime layout (installed)

```
<install dir>/FileRight.exe                      Electron shell (electron/main.js)
<install dir>/resources/standalone/server.js     Next.js standalone server
<install dir>/resources/template.db              first-run seed database
%APPDATA%/FileRight/fileright.db                 your data (created on first run)
%APPDATA%/FileRight/{vault,rules,imports}/       uploaded files & caches
```

On first launch the app copies `template.db` into `%APPDATA%/FileRight/` and
sets `DATABASE_URL` + `FILERIGHT_DATA_DIR` so the server reads/writes there.

## How the desktop port differs from the web app

The web code is shared verbatim except:

- **`lib/app-paths.ts`** — `dataDir()` returns `FILERIGHT_DATA_DIR` (set by the
  Electron shell) or falls back to `<cwd>/data` for the web app. The vault, rules
  and imports routes use it. Backward-compatible: the web app is unchanged.
- **`next.config.ts`** — `output: "standalone"` and `better-sqlite3` added to
  `serverExternalPackages`.
- **`app/api/reset/route.ts`** — the "re-seed with demo data" option is disabled
  in the packaged app (it shelled out to a CLI script); the wipe still works.

## Known limitations / follow-ups

- **OCR is fully offline** — the English Tesseract model is bundled
  (`build-resources/tesseract/eng.traineddata`, shipped to `resources/tesseract`)
  and pre-seeded into a local cache on first scan, so receipt OCR never calls a
  CDN. The build downloads the model once if it's missing.
- **App icon** — drop a 256×256 `build-resources/icon.ico` to brand the app and
  installer; electron-builder picks it up automatically. Until then the default
  Electron icon is used.
- **Code signing** — the installer is unsigned, so Windows SmartScreen may warn
  on first run. Add a code-signing certificate to `electron-builder.yml` to
  remove the warning.
- **Native ABI** — `better-sqlite3` is rebuilt for the exact Electron version at
  build time; bump Electron and rebuild (`npm run desktop:build`) together.
