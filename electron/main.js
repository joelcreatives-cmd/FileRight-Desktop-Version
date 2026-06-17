// FileRight desktop — Electron main process.
//
// Responsibilities:
//   1. Resolve a per-user, writable data directory (the install dir is read-only).
//   2. On first launch, materialise the SQLite DB from the bundled template.
//   3. Boot the Next.js standalone server as a background child process on a
//      free localhost port, then point a BrowserWindow at it.
//
// In dev (`npm run desktop:dev`) we skip steps 2–3 and just load the URL of an
// already-running `next dev` server (FILERIGHT_DEV_URL).

const { app, BrowserWindow, shell, dialog } = require("electron");
const path = require("node:path");
const fs = require("node:fs");
const net = require("node:net");
const { spawn } = require("node:child_process");

// Keep the userData folder stable as "FileRight" in both dev and packaged runs.
app.setName("FileRight");

const DEV_URL = process.env.FILERIGHT_DEV_URL || null; // set only by desktop:dev
const isDev = !app.isPackaged && !!DEV_URL;

/** @type {import("child_process").ChildProcess | null} */
let serverProcess = null;
/** @type {BrowserWindow | null} */
let mainWindow = null;
let appUrl = DEV_URL;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Ask the OS for an unused TCP port on the loopback interface. */
function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

/** Resolve once something is accepting connections on the port (or time out). */
function waitForPort(port, host = "127.0.0.1", timeoutMs = 30000) {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    const attempt = () => {
      const socket = net.connect(port, host);
      socket.once("connect", () => {
        socket.destroy();
        resolve();
      });
      socket.once("error", () => {
        socket.destroy();
        if (Date.now() - start > timeoutMs) {
          reject(new Error(`Timed out waiting for the app server on ${host}:${port}`));
        } else {
          setTimeout(attempt, 200);
        }
      });
    };
    attempt();
  });
}

/** Copy the pre-migrated template DB into userData on first run. Returns its path. */
function ensureDatabase(userDataDir) {
  const dbPath = path.join(userDataDir, "fileright.db");
  if (!fs.existsSync(dbPath)) {
    const template = path.join(process.resourcesPath, "template.db");
    fs.copyFileSync(template, dbPath);
  }
  return dbPath;
}

/** Fork the Next standalone server (as plain Node) and resolve with its base URL. */
async function startServer() {
  const userDataDir = app.getPath("userData");
  fs.mkdirSync(userDataDir, { recursive: true });

  const dbPath = ensureDatabase(userDataDir);
  const port = await getFreePort();
  const host = "127.0.0.1";

  // Packaged: the standalone bundle is shipped via extraResources → resources/standalone.
  // Unpackaged (manual run): fall back to the in-repo build output.
  const standaloneDir = app.isPackaged
    ? path.join(process.resourcesPath, "standalone")
    : path.join(__dirname, "..", ".next", "standalone");
  const serverEntry = path.join(standaloneDir, "server.js");

  if (!fs.existsSync(serverEntry)) {
    throw new Error(`Standalone server not found at ${serverEntry}. Did the desktop build run?`);
  }

  serverProcess = spawn(process.execPath, [serverEntry], {
    cwd: standaloneDir,
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: "1", // run the Electron binary as a normal Node runtime
      NODE_ENV: "production",
      PORT: String(port),
      HOSTNAME: host,
      DATABASE_URL: `file:${dbPath}`,
      FILERIGHT_DATA_DIR: userDataDir,
      FILERIGHT_PACKAGED: "1",
      // Bundled offline OCR model (extraResources → resources/tesseract).
      FILERIGHT_TESSDATA_DIR: path.join(process.resourcesPath, "tesseract"),
    },
    stdio: ["ignore", "pipe", "pipe"],
  });

  serverProcess.stdout.on("data", (d) => process.stdout.write(`[next] ${d}`));
  serverProcess.stderr.on("data", (d) => process.stderr.write(`[next] ${d}`));
  serverProcess.on("exit", (code) => {
    serverProcess = null;
    // If the server dies before the window is up, surface it instead of hanging.
    if (!mainWindow && code !== 0 && code !== null) {
      dialog.showErrorBox(
        "FileRight failed to start",
        `The application server exited unexpectedly (code ${code}).`
      );
      app.quit();
    }
  });

  await waitForPort(port, host);
  return `http://${host}:${port}`;
}

// ---------------------------------------------------------------------------
// Window
// ---------------------------------------------------------------------------

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 940,
    minHeight: 600,
    backgroundColor: "#0a0a0a",
    show: false,
    title: "FileRight",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  // Show a lightweight splash until the app URL is loaded.
  mainWindow.loadFile(path.join(__dirname, "loading.html"));
  mainWindow.once("ready-to-show", () => mainWindow.show());

  // Open external links (BIR, MyEG, GCash guides, etc.) in the system browser;
  // keep in-app navigation on the local server.
  const isInternal = (url) =>
    !!appUrl && (url.startsWith(appUrl) || url.startsWith("http://127.0.0.1") || url.startsWith("http://localhost"));

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isInternal(url)) return { action: "allow" };
    shell.openExternal(url);
    return { action: "deny" };
  });
  mainWindow.webContents.on("will-navigate", (event, url) => {
    if (!isInternal(url)) {
      event.preventDefault();
      shell.openExternal(url);
    }
  });

  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

// ---------------------------------------------------------------------------
// App lifecycle
// ---------------------------------------------------------------------------

if (!app.requestSingleInstanceLock()) {
  // A second instance would contend for the same SQLite file — refuse it.
  app.quit();
} else {
  app.on("second-instance", () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    createWindow();
    try {
      appUrl = isDev ? DEV_URL : await startServer();
      if (isDev) {
        // Dev server may still be compiling — wait for the port, then load.
        const u = new URL(DEV_URL);
        await waitForPort(Number(u.port) || 80, u.hostname);
      }
      if (mainWindow) await mainWindow.loadURL(appUrl);
    } catch (err) {
      dialog.showErrorBox("FileRight failed to start", String(err && err.message ? err.message : err));
      app.quit();
    }

    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") app.quit();
  });

  const stopServer = () => {
    if (serverProcess) {
      serverProcess.kill();
      serverProcess = null;
    }
  };
  app.on("before-quit", stopServer);
  app.on("will-quit", stopServer);
  process.on("exit", stopServer);
}
