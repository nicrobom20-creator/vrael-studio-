// Перед сборкой: собирает бинарные ассеты (CC0, Poly Haven) из base64-частей assets-b64/ в public/.
// Нужен, потому что репозиторий наполняется через API, принимающий только текст.
import fs from "node:fs";
import path from "node:path";
const dir = "assets-b64";
if (!fs.existsSync(dir)) { console.log("assets-b64 нет — пропуск"); process.exit(0); }
const manifest = JSON.parse(fs.readFileSync(path.join(dir, "manifest.json"), "utf8"));
for (const [file, parts] of Object.entries(manifest)) {
  const out = path.join("public", file);
  if (fs.existsSync(out)) continue;
  const b64 = parts.map((p) => fs.readFileSync(path.join(dir, p), "utf8")).join("").replace(/\s+/g, "");
  if (b64.length < 1000) { console.error("ПУСТОЙ/БИТЫЙ ассет", file); process.exit(1); }
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, Buffer.from(b64, "base64"));
  console.log("restored", file, fs.statSync(out).size);
}
