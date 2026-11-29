# DM Board

A dashboard for running a Dungeons & Dragons session: a scene-based soundboard,
timers, a random-event generator, a dice roller, battle maps with a player screen,
party tracking, and fast search across your D&D Beyond content. It runs as a small
local server and you use it in a browser.

It ships as a desktop package for macOS, Windows and Linux, and it can also be run
from source.

> ## This project was vibe coded
>
> Every line in this repository was written by an AI agent (Perplexity Computer)
> working from plain-language requests in a single long conversation. The person who
> asked for it described what they wanted and tried the result; they did not write or
> review the code line by line.
>
> What that means for you:
>
> - Treat it as a personal tool, not as audited software. Read the code before you
>   trust it with anything that matters.
> - The automated checks described under [What has been tested](#what-has-been-tested)
>   are real, but they are smoke tests. They show that the packages install and start
>   and that the main screens work. They do not show that every feature is correct.
> - The D&D Beyond integration uses endpoints that are not a public API and can stop
>   working at any time. See [D&D Beyond](#dd-beyond).
> - The packages are unsigned. Your operating system will warn you about them.
> - There is no warranty and no support. Issues and fixes are welcome, with no promise
>   of a response.

## Contents

- [Features](#features)
- [Install](#install)
- [Browsers](#browsers)
- [Using it](#using-it)
- [D&D Beyond](#dd-beyond)
- [Where your data lives](#where-your-data-lives)
- [Configuration](#configuration)
- [Security and privacy](#security-and-privacy)
- [Run from source](#run-from-source)
- [Project layout](#project-layout)
- [Building the packages](#building-the-packages)
- [What has been tested](#what-has-been-tested)
- [Known limits](#known-limits)
- [Troubleshooting](#troubleshooting)
- [Sounds and credits](#sounds-and-credits)
- [Licence and trademarks](#licence-and-trademarks)

## Features

**Soundboard**

- 62 bundled folk-horror sounds: 16 music tracks, 19 ambience loops, 11 creature
  sounds, 9 foley sounds and 7 stingers. No ads and no accounts.
- Scenes. A campaign is a list of scenes (chapters or locations); each scene has its
  own music, ambience and one-shot trigger buttons. Pick the scene the party is in and
  the board shows the buttons for it. Scenes can be added, renamed, reordered,
  duplicated and deleted, and each pad has its own volume.
- A ready-made campaign for *The Crooked Moon* with 18 scenes, from the Ghostlight
  Express to Moonfall, plus a drop-in combat scene.
- Upload your own audio. It appears in the library and can be added to any scene.
- Output routing. Send the board's audio to a specific output (USB-C, HDMI,
  DisplayPort, Bluetooth, an AirPlay device the system exposes) while the rest of the
  computer keeps using another one.

**Timers and random events**

- Countdown timers and stopwatches with labels and an alarm sound.
- An event timer that fires at a random moment inside a window you set and draws an
  effect, encounter or complication from a table.
- Built-in tables: the Deck of Many Things, the Deck of Many More Things and the
  Inspiration Deck from *The Book of Many Things*, wandering encounters, strangers,
  weather, hazards, wild magic surges, loot and dungeon ambience. Add your own tables
  and entries.

**Dice**

- Any mix of d4, d6, d8, d10, d12, d20 and d100 with modifiers, typed as a formula
  (`3d6+2d8-1`, `4d6kh3`, `2d20kl1`) or built with buttons.
- Advantage and disadvantage, keep-highest and keep-lowest, and a roll history.

**Maps and the player screen**

- Upload battle maps. They are converted to WebP in the browser and stored in the
  database.
- A separate player screen (`#/player`) for a TV or second monitor, with fog of war
  that you reveal by painting on the DM's copy.

**Party and initiative**

- Party list with hit points, armour class and passive scores; damage and healing.
- Initiative tracker with monsters, turn order and rounds.
- Import characters from a D&D Beyond campaign and refresh them during play.

**Compendium search**

- Search monsters, magic items, equipment and spells from D&D Beyond, including the
  books your account owns and content shared through your campaign.
- A local copy in SQLite makes search and autocomplete answer in a few milliseconds.
  Type a few letters anywhere and click a result to open its sheet.

## Install

Download the file for your system from the repository's
[Releases](../../releases) page. Each package carries its own Node.js runtime, so
nothing else needs to be installed apart from a browser.

| System | File |
| --- | --- |
| macOS 11 or later, Apple Silicon and Intel | `DM-Board-<version>-macOS.dmg` |
| Windows 10 or 11, 64-bit | `DM-Board-<version>-Windows-x64-Setup.exe` |
| Linux, 64-bit, with Flatpak | `DM-Board-<version>-Linux-x86_64.flatpak` |

The packages are not signed with an Apple or Microsoft certificate. They work, but
each system shows a warning the first time.

### macOS

1. Open the disk image and drag **DM Board** onto **Applications**.
2. Open DM Board. macOS refuses the first launch because the developer is not verified.
3. Either open **System Settings > Privacy & Security**, scroll down and choose
   **Open Anyway**, or run this once in Terminal:

   ```sh
   xattr -cr "/Applications/DM Board.app"
   ```

   `xattr -cr` removes the "downloaded from the internet" flag from the app, which is
   what triggers the check.

DM Board has no Dock icon and no window of its own. It starts the server in the
background and opens the dashboard in your browser.

### Windows

1. Run the setup program. It installs for the current user only and does not ask for
   administrator rights.
2. SmartScreen shows "Windows protected your PC". Choose **More info**, then
   **Run anyway**.
3. Start DM Board from the Start Menu or the Desktop shortcut.

Uninstall it from **Settings > Apps > Installed apps**. Your campaign data is kept.

### Linux (Flatpak)

Flatpak and the Flathub remote are required. Linux Mint has both out of the box. On
other distributions see <https://flatpak.org/setup/>.

```sh
# Install for the current user. The Freedesktop runtime is fetched from Flathub.
flatpak install --user DM-Board-<version>-Linux-x86_64.flatpak

# Start it (or use the entry in the applications menu).
flatpak run com.dmboard.DMBoard

# Stop it.
flatpak run com.dmboard.DMBoard --quit

# Remove it. Add --delete-data to remove your campaign data as well.
flatpak uninstall --user com.dmboard.DMBoard
```

The sandbox is given network access and nothing else. One consequence is that it
cannot choose a browser by name, so the dashboard opens in your default browser. If
you would rather have it pick Firefox or Chrome itself, allow it to start programs on
the host. This deliberately lifts the sandbox for that purpose:

```sh
flatpak override --user --talk-name=org.freedesktop.Flatpak com.dmboard.DMBoard
```

### Stopping and reopening

On every system the server keeps running after you close the browser tab, so sounds
and timers are not cut off by a stray click. Open DM Board again to get the dashboard
back. To stop the server, use **Settings > Desktop app > Quit DM Board**.

## Browsers

**Firefox is the browser DM Board is built for. Google Chrome is supported as well.**
The launcher opens Firefox if it is installed, otherwise Chrome, otherwise your
default browser. Change the order with `DMBOARD_BROWSER` (see
[Configuration](#configuration)).

The difference that matters is how each one lets a page choose an audio output:

| | Firefox | Google Chrome |
| --- | --- | --- |
| Pick an output | **Choose output** opens Firefox's own device chooser | **List outputs**, then pick from the list |
| Permission asked | Speaker selection only | Microphone, once. Chrome will not name speakers without it. DM Board releases the microphone immediately and never records |
| AirPlay on macOS | Select the AirPlay device as the system output | Same |

Safari and other browsers are not targeted. Most screens will work, but output
selection may be missing.

## Using it

- **Dashboard**: the session at a glance, with the current scene, timers, dice and party.
- **Sounds**: choose a campaign and a scene, press **Start scene**, and use the pads.
  **Edit scenes** changes what each scene contains. **Stop all** silences the board.
- **Timers**: add timers and stopwatches; switch on the event timer, set its window
  and choose which tables it draws from.
- **Dice**: type a formula or click dice into the pool, then roll.
- **Maps**: upload a map, send it to the player screen, and paint to reveal it.
- **Party**: add characters by hand or import them from D&D Beyond.
- **Compendium**: search, or use the search box in the header from any screen.
- **Settings**: link D&D Beyond, build the compendium cache, see storage use, and
  quit the desktop app.

To show the player screen on a TV, open `http://127.0.0.1:8420/#/player` in a second
browser window, drag it to the TV, and use the browser's own full-screen shortcut.
To reach the board from another device on your network, see `DMBOARD_HOST` below.

## D&D Beyond

D&D Beyond has no public API and no sign-in for third-party apps. DM Board uses the
same private endpoints the D&D Beyond website uses, authenticated with your browser
session. This is unofficial, it may break without notice, and you should decide for
yourself whether it fits D&D Beyond's terms of service.

**Linking your account**

1. Sign in at dndbeyond.com in your browser.
2. Open the developer tools (F12, or Option-Command-I on macOS), go to
   **Storage > Cookies** (Firefox) or **Application > Cookies** (Chrome), and select
   `https://www.dndbeyond.com`.
3. Copy the value of the cookie named `CobaltSession`.
4. Paste it into **Settings > D&D Beyond** in DM Board and choose **Link**.
5. Pick the campaign to use.

The cookie is stored in DM Board's database on your computer and is used only to ask
D&D Beyond for short-lived access tokens. It is never sent back to the browser.
Anyone who can read your data folder can read it, and it gives access to your D&D
Beyond account until it expires or you sign out there. **Unlink** removes it.

**What linking gives you**

- Your campaigns and their characters, imported into the party list.
- Compendium search across everything your account can read, including purchased
  books. **Settings > Compendium cache** copies monsters, items and spells into the
  local database so search works offline and instantly.
- Artwork for compendium entries, cached locally as WebP.

Without an account, search covers the free Basic Rules content only.

## Where your data lives

| | Program | Your data | Log |
| --- | --- | --- | --- |
| macOS | `/Applications/DM Board.app` | `~/Library/Application Support/DM Board` | `~/Library/Logs/DM Board/server.log` |
| Windows | `%LOCALAPPDATA%\Programs\DM Board` | `%LOCALAPPDATA%\DM Board` | `%LOCALAPPDATA%\DM Board\logs\server.log` |
| Flatpak | managed by Flatpak | `~/.var/app/com.dmboard.DMBoard/data/dm-board` | `logs/server.log` inside the data folder |
| From source | the checkout | the checkout (`data.db`, `uploads/`) | the terminal |

The data folder holds `data.db` (a SQLite database with settings, scenes, party,
maps, the compendium cache and cached artwork), `uploads/` (your audio files) and an
optional `config.env`. Updating or uninstalling the program does not touch it. To
back up or move your setup, copy that folder while DM Board is not running.

## Configuration

Create `config.env` in the data folder to change the defaults, one setting per line:

```sh
DMBOARD_PORT=8420       # first port to try; the next nine are tried if it is busy
DMBOARD_HOST=127.0.0.1  # 0.0.0.0 lets other devices on your network reach the board
DMBOARD_BROWSER=auto    # auto | firefox | chrome | default
                        # or a bundle id (macOS) / full path to a browser (Windows, Linux)
```

Port 8420 is used because 5000 and 7000 are taken by AirPlay Receiver on macOS.

Setting `DMBOARD_HOST=0.0.0.0` is how you put the player screen on a tablet or let a
second device control the board. Read the next section first.

## Security and privacy

- By default the server listens on `127.0.0.1` only, so nothing outside your computer
  can reach it. In that mode it also rejects requests whose `Host` or `Origin` header
  is not a local address, which blocks other websites from talking to it through your
  browser.
- **There is no login.** If you set `DMBOARD_HOST=0.0.0.0`, everyone on your network
  can use the board, including the Settings screen. Only do that on a network you trust.
- Browsers allow output selection and microphone prompts only on secure origins.
  `http://127.0.0.1` counts as one; `http://<your-lan-address>` does not, so output
  selection is unavailable on other devices.
- DM Board sends nothing anywhere except to D&D Beyond, and only when you link an
  account, sync the compendium, refresh the party or open an entry whose artwork is
  not cached yet. There is no telemetry.
- The D&D Beyond session cookie is stored unencrypted in `data.db`.

## Run from source

Requirements: Node.js 20 or 22 and npm. A C++ toolchain is only needed if no prebuilt
SQLite module exists for your platform.

```sh
git clone https://github.com/r0bm3/dm-board.git
cd dm-board
npm ci            # install dependencies exactly as locked

npm run dev       # development server with hot reload on http://localhost:5000
npm run check     # TypeScript type check
npm run build     # production build into dist/
npm start         # run the production build
```

Environment variables read by the server:

| Variable | Default | Meaning |
| --- | --- | --- |
| `PORT` | `5000` | Port to listen on |
| `HOST` | `0.0.0.0` | Address to bind. The desktop packages set `127.0.0.1` |
| `NODE_ENV` | | `production` serves the built client from `dist/public` |
| `DMBOARD_PACKAGED` | | `1` enables `/api/quit` and the local-only request guard |
| `BETTER_SQLITE3_BINDING` | | Path to a specific native SQLite module |

The server writes `data.db` and `uploads/` into its working directory.

## Project layout

```
client/                React front end (Vite, Tailwind, shadcn/ui, wouter hash routing)
  src/pages/           Maps, Party, PlayerView, Settings and the simple page wrappers
  src/components/      Sounds, Timers, Dice, Initiative, Compendium, MapStage, Shell
  src/lib/             audio engine, dice parser, event tables, scenes, sound pack index
  src/data/            folk-horror.json: the sound pack with per-file credits
  public/packs/        the bundled audio files
server/                Express server
  index.ts             start-up, binding, logging
  routes.ts            REST API (assets, events, party, scenes, player screen, storage)
  storage.ts           SQLite access through better-sqlite3 and Drizzle
  ddb.ts               D&D Beyond session, campaigns and characters
  compendium.ts        D&D Beyond compendium sync and full-text search
shared/schema.ts       database tables and shared types
script/                packaging and tests (see below)
.github/workflows/     builds the packages and tests them on each operating system
PACKAGING.md           how the three packages are built and how they start
```

Design choices worth knowing:

- **Images are stored as binary BLOBs, not base64.** Base64 makes data a third larger
  and has to be decoded on every read. Maps and artwork are converted to WebP first.
- **Audio stays on disk** in `uploads/` and is streamed with range requests.
- **Search uses SQLite full-text search** over the cached compendium, which is what
  makes type-ahead results feel instant.
- **The browser is the user interface.** No browser engine is bundled. Shipping a copy
  of Firefox would roughly double each download and make its security updates this
  project's job, so the launcher uses the browser you already have.

## Building the packages

All three packages are built on Linux, including the macOS disk image and the Windows
installer. `PACKAGING.md` has the details; in short:

```sh
npm ci
script/package-macos.sh      # release/DM-Board-<version>-macOS.dmg
script/package-windows.sh    # release/DM-Board-<version>-Windows-x64-Setup.exe
script/package-flatpak.sh    # release/DM-Board-<version>-Linux-x86_64.flatpak
```

The workflow in `.github/workflows/packages.yml` installs the tools these scripts
need on Ubuntu 24.04 (zig, NSIS, rcodesign, hfsprogs, libdmg-hfsplus, flatpak-builder),
builds the packages, and tests them. Start it from **Actions > Packages > Run
workflow**, or push a tag such as `v1.1.0` to also publish a release with the three
files attached.

In a private repository this workflow uses your GitHub Actions minutes, and the macOS
and Windows jobs are billed at a higher rate than the Linux ones.

## What has been tested

Everything below is automated and runs from the workflow. Results for a given commit
are on the repository's Actions page.

_Results pending: this section is filled in from the first green workflow run._

## Known limits

- **Unsigned packages.** There is no Apple Developer ID, no notarization and no
  Windows code-signing certificate, so the first-launch warnings described under
  [Install](#install) cannot be avoided without paying for certificates.
- **No automatic updates.** Install a newer package over the old one. Your data is kept.
- **Windows on ARM and Linux on ARM** are not built.
- **D&D Beyond** access is unofficial and can break whenever their site changes. The
  session cookie expires and has to be pasted again when it does.
- **One DM, one board.** There are no user accounts, and two browsers editing the
  same thing at once will overwrite each other.
- **AirPlay** has no direct sender in Firefox or Chrome. Select the AirPlay device as
  the system's sound output instead.
- **The Crooked Moon scenes** were assembled from the book's chapter and location
  names with general-purpose folk-horror audio. They are a starting point to edit, not
  official material.

## Troubleshooting

**The app starts but no browser opens.** Open `http://127.0.0.1:8420/` by hand. The
log says which browser the launcher tried and which port it chose.

**"Ports 8420 to 8429 are all in use."** Set another `DMBOARD_PORT` in `config.env`.

**No sound.** Browsers block audio until you interact with the page: click a pad once.
Then check the output picker in the header. If you chose an output that has since been
unplugged, switch back to **System default**.

**Chrome shows only "System default" in the output list.** Press **List outputs** and
allow the microphone prompt. If you denied it earlier, re-enable it from the icon at
the left of the address bar.

**D&D Beyond says the session was rejected.** The cookie expired or was copied with
extra characters. Unlink, sign in to dndbeyond.com again, and paste a fresh value.

**macOS says the app is damaged or cannot be opened.** Run
`xattr -cr "/Applications/DM Board.app"` and open it again.

**Something else.** Look at the log listed under
[Where your data lives](#where-your-data-lives). It records every start, the port, and
any error the server reported.

## Sounds and credits

The bundled pack contains 62 files:

- 16 music tracks by Kevin MacLeod (incompetech.com), licensed under
  [Creative Commons Attribution 4.0](https://creativecommons.org/licenses/by/4.0/).
- 46 ambience, creature, foley and stinger sounds from
  [Freesound](https://freesound.org) contributors, released under
  [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).

The title, author, source link and licence of every file are listed in
`client/src/data/folk-horror.json` and shown in the app under **Sounds > Credits**. If
you redistribute the pack, keep the attribution for the CC BY tracks.

The desktop packages also include Node.js and better-sqlite3; their licences are in
the `LICENSES` folder of each package.

## Licence and trademarks

The code in this repository is released under the MIT licence, as declared in
`package.json`.

DM Board is an unofficial fan project. It is not affiliated with, endorsed by or
sponsored by Wizards of the Coast, D&D Beyond or the publishers of *The Crooked Moon*.
Dungeons & Dragons, D&D Beyond, *The Deck of Many Things* and *The Book of Many
Things* are trademarks of Wizards of the Coast LLC. *The Crooked Moon* is the property
of its publisher. The event tables paraphrase card effects for use at the table; no
rulebook text is reproduced, and none of the compendium content you sync from your own
account is included in this repository.
