export type OS = "macos" | "linux" | "windows" | "ios" | "other";
export type Browser = "firefox" | "safari" | "chromium" | "other";

export function detectOS(): OS {
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return "ios";
  if (/Mac OS X|Macintosh/.test(ua)) return "macos";
  if (/Linux|X11/.test(ua) && !/Android/.test(ua)) return "linux";
  if (/Windows/.test(ua)) return "windows";
  return "other";
}
export function detectBrowser(): Browser {
  const ua = navigator.userAgent;
  if (/Firefox\//.test(ua)) return "firefox";
  if (/Edg\/|Chrome\/|Chromium\//.test(ua)) return "chromium";
  if (/Safari\//.test(ua)) return "safari";
  return "other";
}

export const OUTPUT_HELP: Record<OS, { title: string; steps: string[] }> = {
  macos: {
    title: "macOS",
    steps: [
      "USB-C / HDMI / DisplayPort: plug in the TV, monitor, or DAC, then pick it with “Choose output” (Firefox) or “List outputs” (Chrome).",
      "AirPlay in Safari: use the AirPlay button here to send sound to an Apple TV, HomePod, or AirPlay speaker.",
      "AirPlay in Firefox or Chrome: open Control Center → Sound and pick the AirPlay speaker, then leave this app on “System default”.",
      "Tip: Audio MIDI Setup → “+” → Create Multi-Output Device plays to the laptop and the TV at the same time.",
    ],
  },
  linux: {
    title: "Linux Mint",
    steps: [
      "HDMI / USB-C: plug in the display or DAC, then pick it with “Choose output” (Firefox) or “List outputs” (Chrome). HDMI outputs need the matching profile under Sound Settings → Hardware.",
      "AirPlay: install PipeWire's AirPlay module (pipewire-module-raop-discover) or pulseaudio-module-raop. AirPlay speakers then appear as normal outputs you can pick here.",
      "Bluetooth speakers show up as outputs once paired in Bluetooth Manager.",
    ],
  },
  windows: { title: "Windows", steps: ["Pick HDMI / USB outputs with “Choose output” (Firefox) or “List outputs” (Chrome). AirPlay needs a third-party sender such as TuneBlade."] },
  ios: { title: "iPhone / iPad", steps: ["Use the AirPlay button here, or Control Center → AirPlay."] },
  other: { title: "Your device", steps: ["Pick an output from the device list, or change the system output."] },
};
