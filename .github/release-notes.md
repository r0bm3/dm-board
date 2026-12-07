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

- **Security fixes.** Updates the `ws` library (a flaw that let a device exhaust the
  server's memory). D&D Beyond artwork is only fetched from D&D Beyond's own hosts,
  including after a redirect. Uploaded files, artwork and the fog layer are served
  so a browser shows them and never runs them as a page. Requests are limited per
  address (3000 a minute; access-code attempts 30 a minute), except from the computer
  DM Board runs on. New access codes use every letter equally often.
- **Everyone credited (from 1.3.6).** A new `CREDITS.md` and the Credits window in the app name
  the author of every sound, the makers of both campaigns, and the typefaces and
  icons.
- **Every creator on the Donate button (from 1.3.6).** Kevin MacLeod, Freesound, each of the 46
  sound contributors, Legends of Avantris, Wizards of the Coast, and the makers of
  the icons and typefaces. Each links to a donation page where there is one and to
  the creator's main page where there is not. Nothing is ticked to begin with. It
  still only redirects.
- For people building from source: the three packaging scripts moved into their
  platform folders (`script/macos/package-macos.sh`,
  `script/windows/package-windows.sh`, `script/linux/package-flatpak.sh`).
- The sound list in the source is now `client/src/data/sounds.json` (was
  `folk-horror.json`).
- **Curse of Strahd, ready-made (from 1.3.5).** A second built-in campaign with 19 scenes, from
  the mists and Death House to Castle Ravenloft and the Amber Temple, each with its
  music, ambience and trigger buttons. Twelve more tracks by Kevin MacLeod come with
  it; the ambience and one-shot sounds are the ones already in the pack. It is added
  next to your existing campaigns, which are left as they are. The downloads are
  about 30 MB larger.
- **Campaign choice on the Dashboard (from 1.3.5).** A row at the top of the Dashboard picks the
  campaign; the soundboard's scene list follows it.
- **Donate button (from 1.3.4).** One button in the sidebar (a heart in the header on a phone):
  tick Kevin MacLeod, who wrote the bundled music, Legends of Avantris, the makers of
  The Crooked Moon, or both, and your browser is sent to their own pages. DM Board
  only redirects; it handles no payments.
- **Maps: scrolling and zoom are separate (from 1.3.3).** The mouse wheel or trackpad now scrolls
  the map up and down instead of resizing it. Zoom has its own buttons in the corner
  of the map; pinching, or Ctrl/Cmd with the wheel, also zooms.
- **Maps open at the largest size the screen allows (from 1.3.3).** **Fill** and **Whole** switch
  between that and the entire map in view, and a new button puts the map full screen.
- **Actions and spells on the map (from 1.3.3).** Click a token for its attacks, spells and
  features: from the D&D Beyond sheet for a character, from the compendium for a
  marker named after a monster. Choose one, click the target, and it is animated on
  the map for everyone. Players can only use their own character. Nothing is rolled
  and no hit points change.
- **HTTPS on your own computer too (from 1.3.2).** The dashboard now opens at
  `https://127.0.0.1:8420/`, with a certificate DM Board makes itself, so the browser
  warns once: choose Advanced and continue. Plain HTTP only sends browsers on to HTTPS.
  Earlier versions also answered plain HTTP on the network address, where an access
  code could cross the network unencrypted; that is closed.
- **Port 443 as an option (from 1.3.2).** Settings > Start-up settings > Port offers 443, the
  standard HTTPS port, so addresses need no `:8420`. Saving asks the operating system
  for what that takes through its own prompt: on Linux the kernel setting for ports
  below 1024 and ufw or firewalld, on Windows a firewall rule, on macOS the firewall
  if it is on. The Flatpak needs an opt-in before it can ask; see "Port 443" in the
  README.
- **Player page.** Players open a link on a phone, tablet or laptop, sign in with a
  separate player code, pick their character and see the map as far as it has been
  revealed, the tokens and their own hit points. A table display shows the same map on
  a TV or second screen, and the soundboard can optionally play on the players' devices.
- **Soundboard fixes.** One music loop and one ambience loop at a time: starting
  another replaces the one that is playing. Pressing a playing button stops it at
  once. Loops that are playing but have no button in the current scene are listed
  under "Also playing" so they can be stopped.
- **Compendium fix.** The local copy is built automatically the first time you
  search, and opening a result no longer leaves a spinner.
- **A d20 icon, and quitting from it stops everything.** macOS: DM Board now stays in
  the Dock while it runs; quit it there or with Cmd-Q. Windows: an icon in the
  notification area with Open Dashboard and Quit DM Board. Linux: the menu entry has
  Open Dashboard and Quit DM Board actions; there is no tray icon.
- **Appearance.** Settings > Appearance: dark, light or the device's own setting, your
  own highlight, background, panel and text colours for each mode, six colour sets to
  start from, and a background image with dim, blur and panel opacity.
- **Start-up settings screen.** Settings > Start-up settings edits `config.env` with
  drop-down menus, check boxes and text fields. Changes apply at the next start and
  can only be made on the machine that runs DM Board.
- Screenshots of each feature in the README.
- 1.3.0 was tagged but never published; this is the first release with these changes.
- From 1.2.0: optional trusted certificate from Let's Encrypt. From 1.1.0: server and
  browser on the same machine or on separate machines, Firefox first with Google
  Chrome supported, GPL-3.0-or-later.

These files were built by the workflow in this repository, then installed and started
on GitHub's macOS (Apple Silicon and Intel), Windows and Ubuntu runners before this
release was created. This project was vibe coded; read the notice at the top of the
README.
