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

- The server and the browser can be on the same machine (the default) or on separate
  machines: switch on Settings > Other devices, and other devices connect over HTTPS
  with an access code.
- Packages for Windows and Linux alongside macOS, all built from one codebase.
- Firefox is the primary browser; Google Chrome is supported.
- Released under the GNU General Public License, version 3 or later.

These files were built by the workflow in this repository, then installed and started
on GitHub's macOS (Apple Silicon and Intel), Windows and Ubuntu runners before this
release was created. This project was vibe coded; read the notice at the top of the
README.
