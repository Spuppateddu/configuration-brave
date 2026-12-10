// Writes vimium-c-settings.json into the browser's sync storage for Vimium C (a LevelDB),
// and its CSS into the copy of Vimium C already installed.
// Usage: node vimium-c-sync.mjs <sync leveldb dir> <settings.json> [colors.css] [local leveldb dir]
//   → prints unchanged|written for the sync storage, then for the installed copy:
//     "css unchanged|written|not-installed".
//
// Vimium C reads the sync storage only when it is first installed. After that it
// keeps its own copy in its storage.local ("Local Extension Settings"), so the CSS
// goes there too, and the CSS Vimium C built from it (innerCSS, findCSS, omniCSS)
// is dropped: missing, it is built again from the new CSS at the next start.
// colors.css is this machine's colours, written by best-linux-environment from
// its settings.local; it comes after the repo's CSS, so it wins.
import { readFileSync, mkdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { createRequire } from "node:module";

// classic-level lives in the cache dir install.sh sets up, not in this repo.
const require = createRequire(process.env.BLE_CHROME_NODE_MODULES + "/");
const { ClassicLevel } = require("classic-level");

const [dir, src, colors, localDir] = process.argv.slice(2);
const want = JSON.parse(readFileSync(src, "utf8"));
if (colors && existsSync(colors)) {
  const css = (want.userDefinedCss ?? "").replace(/\n+$/, "");
  want.userDefinedCss = css + "\n\n" + readFileSync(colors, "utf8").replace(/\n+$/, "");
}

// Vimium C may store a value as {"$_serialize": "single", "d": value}: that counts as equal.
function sameWrapped(raw, value) {
  try {
    const v = JSON.parse(raw);
    return v?.$_serialize === "single" && JSON.stringify(v.d) === JSON.stringify(value);
  } catch { return false; }
}

// The browser keeps one row per setting: the key as is, the value JSON-encoded.
mkdirSync(dir, { recursive: true });
const db = new ClassicLevel(dir, { keyEncoding: "utf8", valueEncoding: "utf8" });
await db.open();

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

// The installed copy: only its CSS, so a key map you changed in its options stays.
// No folder yet means Vimium C never ran here: the sync storage above seeds it.
if (localDir) {
  if (!existsSync(join(localDir, "CURRENT"))) {
    console.log("css not-installed");
  } else {
    const local = new ClassicLevel(localDir, { keyEncoding: "utf8", valueEncoding: "utf8" });
    await local.open();
    const current = await local.get("userDefinedCss").catch(() => undefined);
    if (current === JSON.stringify(want.userDefinedCss) || sameWrapped(current, want.userDefinedCss)) {
      console.log("css unchanged");
    } else {
      await local.batch([
        { type: "put", key: "userDefinedCss", value: JSON.stringify(want.userDefinedCss) },
        ...["innerCSS", "findCSS", "omniCSS"].map((key) => ({ type: "del", key })),
      ]);
      console.log("css written");
    }
    await local.close();
  }
}
