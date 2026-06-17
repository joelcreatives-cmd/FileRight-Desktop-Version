import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Emit a self-contained server bundle (.next/standalone/server.js) that the
  // Electron main process forks at runtime. This traces only the files the app
  // actually needs, including a minimal node_modules, so the desktop package
  // doesn't have to ship the full dependency tree.
  output: "standalone",
  serverExternalPackages: [
    "@react-pdf/renderer",
    "pdf-parse",
    "tesseract.js",
    // Native module — keep external so its .node binary is traced (not bundled)
    // into .next/standalone/node_modules, where the desktop build swaps in an
    // Electron-ABI build of it.
    "better-sqlite3",
  ],
  devIndicators: false,
};

export default nextConfig;
