// Writes vimium-c-settings.json into the browser's sync storage for Vimium C (a LevelDB).
// Usage: node vimium-c-sync.mjs <leveldb dir> <settings.json>  → prints unchanged|written
import { readFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";

// classic-level lives in the cache dir install.sh sets up, not in this repo.
const require = createRequire(process.env.BLE_CHROME_NODE_MODULES + "/");
const { ClassicLevel } = require("classic-level");

const [dir, src] = process.argv.slice(2);
const want = JSON.parse(readFileSync(src, "utf8"));

// Chrome keeps one row per setting: the key as is, the value JSON-encoded.
mkdirSync(dir, { recursive: true });
const db = new ClassicLevel(dir, { keyEncoding: "utf8", valueEncoding: "utf8" });
await db.open();

// Vimium C may store a value as {"$_serialize": "single", "d": value}: that counts as equal.
function sameWrapped(raw, value) {
  try {
    const v = JSON.parse(raw);
    return v?.$_serialize === "single" && JSON.stringify(v.d) === JSON.stringify(value);
  } catch { return false; }
}

const changes = [];
for (const [key, value] of Object.entries(want)) {
  const current = await db.get(key).catch(() => undefined);
  const next = JSON.stringify(value);
  if (current !== next && !sameWrapped(current, value)) changes.push({ type: "put", key, value: next });
}
// Other keys (options you set in Vimium C by hand) are left alone.
if (changes.length) await db.batch(changes);
await db.close();
console.log(changes.length ? "written" : "unchanged");
