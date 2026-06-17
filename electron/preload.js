// Minimal, safe bridge. The UI talks to its own bundled localhost server over
// HTTP, so it needs no privileged Node access — we only expose a tiny marker so
// web code can tell it's running inside the desktop shell if it ever needs to.
const { contextBridge } = require("electron");

contextBridge.exposeInMainWorld("fileright", {
  desktop: true,
  platform: process.platform,
});
