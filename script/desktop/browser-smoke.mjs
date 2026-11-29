// Opens a running DM Board in Firefox and Google Chrome and walks the main screens.
//
//   node script/desktop/browser-smoke.mjs [http://127.0.0.1:8420] [firefox,chrome] [--split]
//
// --split also uses the board the way a second machine would: it switches network access
// on, opens the board at this machine's network address over HTTPS, signs in with the
// access code and plays a scene. Requests to the network address reach the server from a
// non-loopback address, which is what it treats as "another device".
//
// Needs playwright-core (npm i --no-save playwright-core), its Firefox build
// (npx playwright-core install firefox) and an installed Google Chrome.
// CHROME_PATH points at a specific Chrome/Chromium binary instead.
import { chromium, firefox } from "playwright-core";

const base = (process.argv[2] || "http://127.0.0.1:8420").replace(/\/$/, "");
// The board sends a browser on to HTTPS. The pages are opened there directly, so that moving
// between screens stays within one page; requests from this script keep using the address given.
const site = await fetch(`${base}/`, { redirect: "manual", headers: { Accept: "text/html" } })
  .then((r) => (r.status === 308 ? new URL(r.headers.get("location")).origin : base), () => base);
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
  // The board sends the browser on to HTTPS, with a certificate it made itself.
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, ignoreHTTPSErrors: true });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errors.push(`console: ${m.text()}`); });
  page.on("response", (r) => { if (r.status() >= 400) errors.push(`HTTP ${r.status()} ${r.url().replace(site, "")}`); });
  const audio = [];
  page.on("response", (r) => { if (/audio|ogg|mpeg/.test(r.headers()["content-type"] || "")) audio.push(r.status()); });

  for (const r of routes) {
    await page.goto(`${site}/#${r}`);
    await page.waitForTimeout(700);
    const text = (await page.locator("#root").innerText()).trim();
    check(`screen ${r} renders`, text.length > 40, `${text.length} characters`);
  }

  // Soundboard: start the current scene, then silence everything.
  await page.goto(`${site}/#/sounds`);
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
    await context.grantPermissions(["microphone"], { origin: site });   // stands in for clicking Allow
    await btn.click();
    await page.waitForTimeout(1200);
    const outs = await page.evaluate(async () => (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "audiooutput" && d.label).length);
    check("Chrome names its outputs after the microphone prompt", outs > 0, `${outs} named outputs`);
  }
  await page.keyboard.press("Escape");

  // Dice.
  await page.goto(`${site}/#/dice`);
  await page.fill(tid("input-formula"), "2d6+1d20+3");
  await page.click(tid("button-roll"));
  await page.waitForTimeout(500);
  check("dice formula rolls", (await page.locator(tid("text-dice-error")).count()) === 0);

  check("no script errors", errors.length === 0, errors.slice(0, 3).join(" | "));
  await browser.close();
}

const launch = (name) => {
  const chromeArgs = ["--use-fake-device-for-media-stream"];
  return name === "firefox"
    ? firefox.launch({ firefoxUserPrefs: { "media.navigator.streams.fake": true, "media.navigator.permission.disabled": true } })
    : chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH, args: chromeArgs } : { channel: "chrome", args: chromeArgs });
};

async function runSplit(name, net) {
  const remote = net.urls[0].replace(/\/$/, "");
  const browser = await launch(name);
  console.log(`\n${name} ${browser.version()} as a second device at ${remote}`);
  // The certificate is made on the server, so a person clicks through one warning here.
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, ignoreHTTPSErrors: true });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  const audio = [];
  page.on("response", (r) => { if (/audio|ogg|mpeg/.test(r.headers()["content-type"] || "")) audio.push(r.status()); });

  await page.goto(`${remote}/#/sounds`);
  await page.waitForSelector(tid("screen-access"), { timeout: 15000 });
  check("a new device is asked for the access code", true);
  await page.fill(tid("input-access-code"), "AAAA-AAAA");
  await page.click(tid("button-access-submit"));
  await page.waitForSelector(tid("text-access-error"), { timeout: 10000 });
  check("a wrong code is turned away", (await page.locator(tid("screen-access")).count()) === 1);
  await page.fill(tid("input-access-code"), net.code);
  await page.click(tid("button-access-submit"));
  await page.waitForSelector(tid("button-start-scene"), { timeout: 15000 });
  check("the right code opens the board", (await page.locator(tid("screen-access")).count()) === 0);

  const api = await page.evaluate(() => ({ secure: window.isSecureContext, sink: typeof HTMLMediaElement.prototype.setSinkId === "function" }));
  check("the HTTPS page is a secure context", api.secure);
  check("output routing is available on the second device", api.sink);
  await page.click(tid("button-start-scene"));
  await page.waitForTimeout(2500);
  const playing = await page.getByText("● playing").count();
  check("a scene plays on the second device", playing > 0 && audio.some((x) => x === 200 || x === 206), `${playing} pads playing, ${audio.length} audio responses`);
  await page.click(tid("button-stop-all"));

  await page.goto(`${remote}/#/settings`);
  await page.waitForSelector(tid("panel-network"), { timeout: 10000 });
  check("settings say the board is used from another device", /connected from/.test(await page.locator(tid("text-network-mode")).innerText()));
  check("the second device cannot quit the server", (await page.locator(tid("button-quit")).count()) === 0);
  await page.reload();
  await page.waitForSelector(tid("panel-network"), { timeout: 10000 });
  check("the device stays signed in after a reload", (await page.locator(tid("screen-access")).count()) === 0);
  if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/split-${name}-settings.png`, fullPage: true });
  await context.close();

  // A player's device: opened with the player link, straight to the player page.
  const tv = await browser.newContext({ viewport: { width: 1920, height: 1080 }, ignoreHTTPSErrors: true });
  const screen = await tv.newPage();
  await screen.goto(net.playerUrls[0]);
  await screen.waitForTimeout(1500);
  check("the player link signs a device in", /#\/player$/.test(screen.url()) && (await screen.locator(tid("screen-access")).count()) === 0, screen.url().replace(/code=[^&]+/, "code=…"));
  await tv.close();

  // A stranger: the page loads, the board does not.
  const other = await browser.newContext({ ignoreHTTPSErrors: true });
  const p2 = await other.newPage();
  await p2.goto(`${remote}/#/party`);
  await p2.waitForSelector(tid("screen-access"), { timeout: 15000 });
  check("a device without the code sees only the code prompt", (await p2.locator(tid("panel-network")).count()) === 0);
  await other.close();

  check("no script errors on the second device", errors.length === 0, errors.slice(0, 3).join(" | "));
  await browser.close();
}

for (const name of wanted) {
  try { await run(name); }
  catch (e) { failed++; console.log(`  FAIL  ${name}: ${String(e.message || e).split("\n")[0]}`); }
}

if (process.argv.includes("--split")) {
  const put = (lan) => fetch(`${base}/api/network`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ lan }) }).then((r) => r.json());
  const before = await fetch(`${base}/api/network`).then((r) => r.json());
  const net = before.lan ? before : await put(true);
  if (!net.lan || !net.urls?.length || !net.code) {
    failed++; console.log(`\n  FAIL  network access could not be switched on: ${JSON.stringify(net).slice(0, 200)}`);
  } else {
    for (const name of wanted) {
      try { await runSplit(name, net); }
      catch (e) { failed++; console.log(`  FAIL  ${name} (second device): ${String(e.message || e).split("\n")[0]}`); }
    }
  }
  if (!before.lan) await put(false);
}
console.log(failed ? `\n${failed} failed` : "\nall passed");
process.exit(failed ? 1 : 0);
