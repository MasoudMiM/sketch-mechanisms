// Regenerates the README screenshots of the Insert mechanism dialog.
// Requires a Chromium/Chrome binary: set CHROME=... or rely on PATH.
// Usage: npm run shots
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve } from "node:path";

const BIN = process.env.CHROME ??
  ["chromium-browser", "chromium", "google-chrome", "chrome"].find(
    (b) => { try { execFileSync(b, ["--version"], { stdio: "ignore" }); return true; } catch { return false; } });
if (!BIN) { console.error("No Chromium/Chrome found; set CHROME=/path/to/chrome"); process.exit(1); }

const html = "file://" + resolve("test/dialog-shot.html");
const shots = [
  { out: "assets/insert-dialog-cam.png", url: `${html}?type=cam&slider.Dwell=0.4&yaml=1` },
  { out: "assets/insert-dialog-fourbar.png", url: `${html}?type=fourbar&yaml=1` },
];
for (const { out, url } of shots) {
  execFileSync(BIN, [
    "--headless=new", "--disable-gpu", "--no-sandbox",
    "--force-device-scale-factor=2", "--window-size=1060,820",
    "--hide-scrollbars", "--virtual-time-budget=2500",
    `--screenshot=${out}`, url,
  ], { stdio: ["ignore", "ignore", "inherit"] });
  console.log("wrote", out, existsSync(out) ? "" : "(MISSING!)");
}
