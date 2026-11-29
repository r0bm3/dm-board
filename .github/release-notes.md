DM Board is a dashboard for running a Dungeons & Dragons session: a scene-based
soundboard, timers, random events, dice, maps with a player screen, party tracking and
D&D Beyond compendium search. See the [README](https://github.com/r0bm3/dm-board#readme)
for the full guide.

## Downloads

| System | File |
| --- | --- |
| macOS 11 or later, Apple Silicon and Intel | `DM-Board-VERSION-macOS.dmg` |
| Windows 10 or 11, 64-bit | `DM-Board-VERSION-Windows-x64-Setup.exe` |
| Linux, 64-bit, Flatpak | `DM-Board-VERSION-Linux-x86_64.flatpak` |

`SHA256SUMS.txt` lists the checksum of each file.

## The packages are unsigned

- **macOS**: drag the app to Applications, then run
  `xattr -cr "/Applications/DM Board.app"` once, or use
  System Settings > Privacy & Security > Open Anyway.
- **Windows**: SmartScreen shows "Windows protected your PC". Choose More info, then
  Run anyway.
- **Linux**: `flatpak install --user DM-Board-VERSION-Linux-x86_64.flatpak`, then
  `flatpak run com.dmboard.DMBoard`.

## In this version

- **Optional trusted certificate from Let's Encrypt.** With a public domain name (a
  free DuckDNS name is enough) other devices open the board without a certificate
  warning. Set it up under Settings > Other devices; DM Board requests and renews the
  certificate by itself. Proof by DuckDNS or Cloudflare DNS record works for a board
  that is only reachable inside your network; proof by a file on port 80 is there for
  servers reachable from the internet. Tested against Let's Encrypt's Pebble test
  server, not against the live service: see "What has been tested" in the README.
- Certificate files supplied with `DMBOARD_TLS_CERT` and `DMBOARD_TLS_KEY` are reloaded
  when another client renews them.
- From 1.1.0: server and browser on the same machine or on separate machines, packages
  for macOS, Windows and Linux, Firefox first with Google Chrome supported, GPL-3.0-or-later.

These files were built by the workflow in this repository, then installed and started
on GitHub's macOS (Apple Silicon and Intel), Windows and Ubuntu runners before this
release was created. This project was vibe coded; read the notice at the top of the
README.
