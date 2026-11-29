// Opens a running DM Board in Firefox and Google Chrome and walks the main screens.
//
//   node script/desktop/browser-smoke.mjs [http://127.0.0.1:8420] [firefox,chrome]
//
// Needs playwright-core (npm i --no-save playwright-core), its Firefox build
// (npx playwright-core install firefox) and an installed Google Chrome.
// CHROME_PATH points at a specific Chrome/Chromium binary instead.
import { chromium, firefox } from "playwright-core";

const base = (process.argv[2] || "http://127.0.0.1:8420").replace(/\/$/, "");
const wanted = (process.argv[3] || "firefox,chrome").split(",");
const routes = ["/", "/sounds", "/dice", "/timers", "/maps", "/party", "/compendium", "/settings"];
let failed = 0;
const check = (name, ok, detail = "") => {
  if (!ok) failed++;
  console.log(`  ${ok ? "ok   " : "FAIL "} ${name}${detail ? ` (${detail})` : ""}`);
};
const tid = (id) => `[data-testid="${id}"]`;

async function run(name) {
  const chromeArgs = ["--use-fake-device-for-media-stream"];
  const browser = name === "firefox"
    ? await firefox.launch({ firefoxUserPrefs: { "media.navigator.streams.fake": true, "media.navigator.permission.disabled": true } })
    : await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH, args: chromeArgs } : { channel: "chrome", args: chromeArgs });
  console.log(`\n${name} ${browser.version()}`);
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errors.push(`console: ${m.text()}`); });
  page.on("response", (r) => { if (r.status() >= 400) errors.push(`HTTP ${r.status()} ${r.url().replace(base, "")}`); });
  const audio = [];
  page.on("response", (r) => { if (/audio|ogg|mpeg/.test(r.headers()["content-type"] || "")) audio.push(r.status()); });

  for (const r of routes) {
    await page.goto(`${base}/#${r}`);
    await page.waitForTimeout(700);
    const text = (await page.locator("#root").innerText()).trim();
    check(`screen ${r} renders`, text.length > 40, `${text.length} characters`);
  }

  // Soundboard: start the current scene, then silence everything.
  await page.goto(`${base}/#/sounds`);
  await page.click(tid("button-start-scene"));
  await page.waitForTimeout(2500);
  const playing = await page.getByText("● playing").count();
  check("starting a scene plays its ambience", playing > 0, `${playing} pads playing`);
  check("sound files were fetched", audio.some((s) => s === 200 || s === 206), `${audio.length} audio responses`);
  await page.click(tid("button-stop-all"));
  await page.waitForTimeout(600);
  check("stop all silences the board", (await page.getByText("● playing").count()) === 0);

  // Output picker: Firefox has its own chooser; Chrome lists speakers after a microphone prompt.
  await page.click(tid("button-output-picker"));
  await page.waitForTimeout(400);
  const api = await page.evaluate(() => ({
    sink: typeof HTMLMediaElement.prototype.setSinkId === "function",
    select: !!(navigator.mediaDevices && navigator.mediaDevices.selectAudioOutput),
    secure: window.isSecureContext,
  }));
  check("page is a secure context (needed for output selection)", api.secure);
  check("output routing is available (setSinkId)", api.sink);
  if (name === "firefox") {
    check("Firefox offers its output chooser", api.select && (await page.locator(tid("button-choose-output")).isVisible()));
  } else {
    const btn = page.locator(tid("button-list-outputs"));
    check("Chrome offers the output list button", !api.select && (await btn.isVisible()));
    await context.grantPermissions(["microphone"], { origin: base });   // stands in for clicking Allow
    await btn.click();
    await page.waitForTimeout(1200);
    const outs = await page.evaluate(async () => (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "audiooutput" && d.label).length);
    check("Chrome names its outputs after the microphone prompt", outs > 0, `${outs} named outputs`);
  }
  await page.keyboard.press("Escape");

  // Dice.
  await page.goto(`${base}/#/dice`);
  await page.fill(tid("input-formula"), "2d6+1d20+3");
  await page.click(tid("button-roll"));
  await page.waitForTimeout(500);
  check("dice formula rolls", (await page.locator(tid("text-dice-error")).count()) === 0);

  check("no script errors", errors.length === 0, errors.slice(0, 3).join(" | "));
  await browser.close();
}

for (const name of wanted) {
  try { await run(name); }
  catch (e) { failed++; console.log(`  FAIL  ${name}: ${String(e.message || e).split("\n")[0]}`); }
}
console.log(failed ? `\n${failed} failed` : "\nall passed");
process.exit(failed ? 1 : 0);
