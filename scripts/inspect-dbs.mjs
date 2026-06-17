import Database from "better-sqlite3";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
for (const rel of ["dev.db", "prisma/dev.db"]) {
  const full = path.join(root, rel);
  try {
    const db = new Database(full, { readonly: true });
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").all();
    console.log(`${rel}: ${tables.map((t) => t.name).join(", ") || "(empty)"}`);
    db.close();
  } catch (err) {
    console.log(`${rel}: ${err.message}`);
  }
}
