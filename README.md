# DM Board

A dashboard for running a Dungeons & Dragons session: a scene-based soundboard,
timers, a random-event generator, a dice roller, battle maps with a page for the players,
party tracking, and fast search across your D&D Beyond content. It runs as a small
local server and you use it in a browser.

It ships as a desktop package for macOS, Windows and Linux, and it can also be run
from source. The server and the browser can sit on the same computer, or the server
can run on one machine while laptops, tablets and a TV on your network use it.

DM Board is free software under the GNU General Public License, version 3 or later.

> ## Notice and Disclaimer
>
> This repository heavily used an AI agent (Perplexity Computer) to write code,
> I described what I wanted and tried the out the result; I've writen some of 
> the code and personally reviewed most of it.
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

- [Quick Tour](#quick-tour)
- [Features](#features)
- [Install](#install)
- [Browsers](#browsers)
- [Using it](#using-it)
- [Same machine or separate machines](#same-machine-or-separate-machines)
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
- [Donate](#donate)

## Quick Tour

The screenshots were taken with made-up characters and a map drawn
for this page.

**Dashboard.** The soundboard, dice, random events and timers of the current scene on
one screen.

![Dashboard with the current scene's sounds, the dice roller and the random event timer](docs/images/dashboard.webp)

**Soundboard.** Scenes with their own music, ambience and one-shot triggers, the
bundled folk-horror library underneath, and **Stop all** always in the top bar.

![Soundboard showing the Crooked House scene with a music loop and two ambience loops playing](docs/images/soundboard.webp)

**Timers and random events.** Any number of countdowns and stopwatches, and a timer
that draws an event from the tables you switch on at a random moment in the range you set.

![Random event timer with its event tables and log, next to four running timers](docs/images/timers-events.webp)

**Dice.** Click dice or type a formula such as `2d8+3d6+1d4+3`, with advantage,
disadvantage and saved rolls.

![Dice roller with a formula, quick-roll buttons and the roll history](docs/images/dice.webp)

**Maps.** Your own map images with a grid, fog of war you paint away, and tokens for
the party and monsters.

![Map screen with fog of war partly revealed and five tokens on a dungeon map](docs/images/maps.webp)

**Player page and table display.** Players open a link on their phone and see only
what has been revealed; the table display shows the same on a TV or second screen.

<p>
  <img src="docs/images/player-phone.webp" alt="Player page on a phone showing the revealed part of the map and the player's hit points" width="24%">
  <img src="docs/images/table-display.webp" alt="Table display showing the revealed part of the map with tokens" width="74%">
</p>

**Party and initiative.** Characters by hand or from D&D Beyond, and an initiative
tracker with hit points and conditions.

![Party list with four characters next to the initiative order of a fight with three ghouls](docs/images/party-initiative.webp)

**Compendium.** Search monsters, magic items, equipment and spells from D&D Beyond
and open an entry without leaving the board.

![Compendium search for fire with the Fireball spell open](docs/images/compendium.webp)

**Appearance.** Light or dark, your own colours and a background image. Shown here:
the Moss colour set over a picture, and the plain light mode.

<p>
  <img src="docs/images/appearance.webp" alt="Appearance panel with mode, colour set, background image sliders and colour fields, in a green theme over a background image" width="49%">
  <img src="docs/images/appearance-light.webp" alt="The soundboard in light mode" width="49%">
</p>

**Start-up settings.** The browser, port, network access and HTTPS options, without
editing a file.

![Start-up settings panel with drop-down menus, check boxes and text fields](docs/images/settings.webp)

## Features

**Soundboard**

- 74 bundled folk-horror and gothic sounds: 28 music tracks, 19 ambience loops, 11
  creature sounds, 9 foley sounds and 7 stingers. No ads and no accounts.
- Scenes. A campaign is a list of scenes (chapters or locations); each scene has its
  own music, ambience and one-shot trigger buttons. Pick the scene the party is in and
  the board shows the buttons for it. Scenes can be added, renamed, reordered,
  duplicated and deleted, and each pad has its own volume.
- One loop at a time. Starting a music or ambience loop ends the loop that was
  playing; a scene's start button still starts that scene's set together. One-shots
  play over the loop. Pressing a button that is playing stops that sound at once.
  Anything still playing that has no button in the current scene is listed under
  **Also playing**, where one click stops it.
- A ready-made campaign for *The Crooked Moon* with 18 scenes, from the Ghostlight
  Express to Moonfall, plus a drop-in combat scene.
- A ready-made campaign for *Curse of Strahd* with 19 scenes, from the mists and Death
  House through Vallaki, Castle Ravenloft and the Amber Temple, with a scene for
  Strahd himself and a drop-in combat scene. Its music is by Kevin MacLeod, including
  his recording of Bach's Toccata and Fugue in D minor for the castle's organ.
- Choose the campaign at the top of the Dashboard. The soundboard's scene list follows
  it. Campaigns you add yourself appear there too; with more than four the buttons
  become a drop-down menu.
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

**Maps and the player page**

- Upload battle maps. They are converted to WebP in the browser and stored in the
  database.
- Fog of war that you reveal by painting on the DM's copy.
- A page of their own for the players (`#/player`), opened on each player's phone,
  tablet or laptop with a separate player code. A player picks their character and
  gets the shared map with its fog, everyone's tokens, their own character (hit
  points, armor class, ability scores, conditions, a link to the D&D Beyond sheet)
  and the party. They can drag their own token and double-tap to point at something
  for the whole table.
- The map opens as large as the screen allows. The mouse wheel or a trackpad scrolls
  it up and down (Shift scrolls sideways) and dragging moves it. Zoom has its own
  buttons in the corner of the map, next to **Fill** (as large as the screen allows),
  **Whole** (the entire map in view) and a full-screen button. Pinching zooms on a
  touch screen, and so does Ctrl or Cmd with the wheel.
- Click a token to see what it can do. A character lists its attacks, prepared
  spells and features from its D&D Beyond sheet; a marker named after a monster in
  the compendium ("Goblin", "Goblin 2") lists that monster's actions and spells. Any
  other marker gets five quick effects. Choose one, click the target, and the attack
  or spell plays on the map for everyone: a slash, a shot, a bolt, a beam, a cone, a
  burst sized in feet from the grid, a heal or an aura, coloured by damage type. The
  DM can open any token; a player only their own. The animation is for show: DM
  Board does not roll the attack or change anyone's hit points.
- Tokens for the party (portraits and hit points come from D&D Beyond) and named
  markers for monsters. Markers under fog, or marked hidden, are not shown to players.
- Optionally, players hear what the soundboard plays on their own devices.
- A table display (`#/player/tv`) for a TV or second monitor: the same map without
  controls.

**Party and initiative**

- Party list with hit points, armour class and passive scores; damage and healing.
- Initiative tracker with monsters, turn order and rounds.
- Import characters from a D&D Beyond campaign and refresh them during play.

**Appearance**

- Dark, light, or whichever the device is set to.
- Four colours per mode: highlight, background, panels and text. Pick them with the
  colour picker or type a hex value; borders, the sidebar and secondary text are
  worked out from those four. Six colour sets to start from.
- A background image of your own behind the DM's screens, with dim, blur and panel
  opacity sliders.
- One look for the whole board, stored on the server under **Settings > Appearance**.
  The player page and the table display keep the dark colours, because the map sits
  on black.

**Compendium search**

- Search monsters, magic items, equipment and spells from D&D Beyond, including the
  books your account owns and content shared through your campaign.
- A local copy in SQLite makes search and autocomplete answer in a few milliseconds.
  The copy is built automatically the first time you search, and again when you link
  your account or pick a campaign; until it is ready, searches are answered live from
  D&D Beyond. **Settings > Compendium cache** rebuilds it on demand.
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

DM Board has no window of its own: it starts the server and opens the dashboard in
your browser. It stays in the Dock while the server runs. Click the Dock icon to bring
the dashboard back, and quit it there (or with Cmd-Q) to stop the server.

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
back. To stop everything:

- **macOS**: quit DM Board from its Dock icon, its menu, or with Cmd-Q.
- **Windows**: right-click the d20 icon in the notification area (next to the clock,
  possibly behind the **^** arrow) and choose **Quit DM Board**. A left click on the
  icon opens the dashboard.
- **Linux**: right-click DM Board in the applications menu and choose **Quit DM Board**,
  or run `flatpak run com.dmboard.DMBoard --quit`. The Flatpak has no window, so there
  is no panel or tray icon while it runs.
- **Anywhere**: **Settings > Desktop app > Quit DM Board** in the dashboard.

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
- **Maps**: upload a map, send it to the players, and paint to reveal it. With the
  hand tool, click a token for its actions and spells. The
  **Players** button places tokens, locks or unlocks token movement, shares the
  soundboard's audio and shows the link to hand to the players.
- **Party**: add characters by hand or import them from D&D Beyond.
- **Compendium**: search, or use the search box in the header from any screen.
- **Settings**: link D&D Beyond, build the compendium cache, see storage use, let
  other devices in, and quit the desktop app.

To show the map on a TV, open `https://127.0.0.1:8420/#/player/tv` in a second
browser window, drag it to the TV, and use the browser's own full-screen shortcut.
To reach the board from another device on your network, see the next section.

## Same machine or separate machines

DM Board has two parts: a server that holds your data and files, and the browser that
shows the board. They can be arranged in two ways, and the same packages and the same
source do both.

| | Same machine | Separate machines |
| --- | --- | --- |
| Server listens on | `127.0.0.1` only | every network interface |
| Address you open | `https://127.0.0.1:8420/` | `https://<server address>:8420/` |
| Who gets in | browsers on that computer | browsers on that computer, plus any device that enters the access code |
| Encryption | HTTPS with a certificate the server makes for itself | the same, with a second certificate that names the server's network addresses |
| This is the default | yes | no, you switch it on |

### Same machine

Nothing to set up. Install the package, start it, and the dashboard opens in your
browser. Nothing outside the computer can connect.

The dashboard is served over HTTPS here as well, at `https://127.0.0.1:8420/`. The
first time, the browser warns that the certificate is not trusted, because DM Board
made it itself and no authority vouches for it. Choose **Advanced** and continue
(Firefox: **Accept the Risk and Continue**; Chrome: **Proceed to 127.0.0.1**). Firefox
remembers that; Chrome asks again from time to time. The certificate for this address
is separate from the one other devices see and lasts 825 days, so the exception is not
lost when the computer's network address changes. If you supply a certificate of your
own (`DMBOARD_TLS_CERT`), that one is used here too.

Plain HTTP still exists on `127.0.0.1` for two things only. A browser that opens
`http://127.0.0.1:8420/` is sent on to the HTTPS address, which is how the launcher
opens the dashboard. And the launcher asks the server whether it is running and tells
it to stop over plain HTTP, on connections that never leave the computer. The page
itself is not served over plain HTTP, so the browser has no occasion to send a code,
a session or a D&D Beyond cookie that way.

### Separate machines

Use this to run the board on a desktop or a small always-on machine and control it
from a laptop, to give each player the player page on their own device, or to let a
co-DM in.

**On the machine that will be the server**

1. Open **Settings > Other devices** and switch on **Let other devices on this
   network use the board**. The server starts listening on the network straight away;
   no restart is needed.
2. The panel now shows the address for other devices, an **access code** such as
   `K7QM-4XPD`, a link that already contains the code, a **player code** and
   **player link** for the players, and a link for a table display (TV).

**For the players**

Send the player link (or the address plus the player code) to the players. Each one
opens it, picks their character, and stays signed in on that device. The player code
opens only the player page: the map on the table, the party and the sounds you share.
It cannot reach the dashboard, Settings, your other maps or your D&D Beyond account.
Character details are the ones last fetched from D&D Beyond; press **Refresh** under
Party to update them.

The same thing can be done without the browser by putting `DMBOARD_HOST=0.0.0.0` in
`config.env` (see [Configuration](#configuration)). The address and the access code
are then written to the log each time the server starts.

**On every other device**

1. Open the address shown in the panel, for example `https://192.168.1.20:8420/`, or
   use the link that contains the code.
2. The browser warns that the certificate is not trusted. That is expected: the
   server made the certificate itself, so no authority vouches for it. Choose
   **Advanced** and continue (Firefox: **Accept the Risk and Continue**; Chrome:
   **Proceed to ...**). The connection is still encrypted.
3. Enter the access code. The device is remembered for 180 days.

**What to know**

- **Sound plays on the device whose browser pressed the button**, not on the server.
  If the speakers are plugged into the server, press the pads in a browser on the
  server. A second device is useful for the compendium, timers and dice. The exception is
  **Players hear the soundboard** (Maps > Players): with it on, each player's page
  plays the same sounds once the player taps to allow sound.
- A browser on the server itself is never asked for the code.
- **New code** in the same panel replaces the access code and signs every other
  device out.
- After eight wrong codes from one address, that address is refused until those
  attempts are ten minutes old.
- Only a browser on the server, or the launcher on the server, can shut the server
  down. Other devices do not see the quit button.
- Plain HTTP is not served to other devices. `http://<server address>:8420/` only
  sends the browser on to the HTTPS address, and an access code sent over plain HTTP
  is refused without being looked at.
- **Firewalls.** The server's port (8420 by default) has to be reachable. Windows
  asks whether to allow the connection the first time; allow it for private
  networks. On macOS, if the firewall is on, allow incoming connections for `node`
  when asked. On Linux with `ufw` enabled: `sudo ufw allow 8420/tcp`.
- This is meant for a home network. Do not forward the port to the internet.

### A trusted certificate from Let's Encrypt

The certificate DM Board makes for itself encrypts the connection, but every browser
warns about it once. [Let's Encrypt](https://letsencrypt.org/) issues certificates that
browsers trust, free of charge, and DM Board can request and renew one by itself. This is
optional: without it everything works as described above.

**What it needs: a public domain name.** Let's Encrypt
[does not issue certificates for `localhost`](https://letsencrypt.org/docs/certificates-for-localhost/)
or for private addresses such as `192.168.1.20`. The name may point at a private
address, though, so a board that is only reachable inside your home network can still
have a trusted certificate. You prove the name is yours in one of three ways
([challenge types](https://letsencrypt.org/docs/challenge-types/)):

| Proof | Needs | Board reachable from the internet? |
| --- | --- | --- |
| **DuckDNS record** | A free name from [duckdns.org](https://www.duckdns.org/) and the token from your DuckDNS page | No. Recommended for a home network |
| **Cloudflare DNS record** | Your own domain on Cloudflare and an API token with the Zone / DNS / Edit permission | No |
| **File on port 80** | Any domain name that leads to your router, and port 80 forwarded to the server | Yes |

**Set it up with DuckDNS**

1. Sign in at duckdns.org, add a name (for example `myboard`), and copy your token.
2. In DM Board on the server, open **Settings**, **Other devices**, switch network
   access on, and open **Trusted certificate from Let's Encrypt**.
3. Enter `myboard.duckdns.org`, choose **DuckDNS record**, paste the token, leave
   **Point the name at this computer's network address** ticked, agree to the
   Let's Encrypt Subscriber Agreement, and choose **Save and request**.
4. After a minute or two the panel shows the certificate and the address list starts
   with `https://myboard.duckdns.org:8420/`. Open that on other devices: no warning.

The same settings can go in `config.env` instead; see [Configuration](#configuration).

**What to know**

- **Use the name, not the number.** The trusted certificate only matches the name.
  Connections by numeric address keep working and keep using the self-made
  certificate, warning included.
- **Renewal is automatic** while DM Board is running. It checks at start and every
  twelve hours, and renews once two thirds of the certificate's lifetime have passed.
  Let's Encrypt certificates last 90 days today and are
  [being shortened to 45 days by 2028](https://letsencrypt.org/2025/12/02/from-90-to-45).
  A board that stays switched off for longer than the remaining lifetime requests a new
  certificate at its next start and uses the self-made one until that arrives.
- **If a request fails** the reason is shown in the panel and in the log, the previous
  certificate (or the self-made one) stays in use, and nothing is retried automatically
  for an hour. Let's Encrypt allows
  [5 failed validations per name per hour and 5 certificates for the same name per week](https://letsencrypt.org/docs/rate-limits/).
  To try your settings without touching those limits, choose **Let's Encrypt test
  service** first: it issues
  [certificates browsers do not trust](https://letsencrypt.org/docs/staging-environment/),
  which is enough to see whether the proof works.
- **Keep the server's address stable.** With DuckDNS the name is pointed at the server's
  current network address at each start and every twelve hours. Reserving the address
  for the server in your router avoids a gap after it changes.
- **Routers with DNS rebind protection** (FRITZ!Box, OpenWrt, pfSense and others) refuse
  public names that lead to an address inside the network. If the name does not open,
  add an exception for it in the router, or use the numeric address.
- **The name becomes public.** Every publicly trusted certificate is recorded in public
  Certificate Transparency logs, so `myboard.duckdns.org` can be looked up by anyone.
  The address it points at is private and not reachable from outside.
- **The token is stored unencrypted**, in `data.db` when entered in Settings or in
  `config.env`. A DuckDNS token can change every name in that DuckDNS account; a
  Cloudflare token should be limited to the one zone.
- **Port 80 proof.** Let's Encrypt fetches a file from `http://<name>/` on port 80,
  from the internet, and accepts it over plain HTTP on that port only. This is the one
  use DM Board has for port 80: it opens the port while a certificate is being
  requested or renewed, answers the proof there and nothing else, and closes it again.
  No page, code or token passes over it. The board's own port answers the proof as
  well, so forwarding the router's port 80 to port 8420 on the server is enough.
  Everything else that arrives over that forward is only sent on to HTTPS; still,
  prefer a DNS proof, or remove the forward once the certificate is issued and add it
  again for renewals. On Linux, ports below 1024 need
  extra rights, and the Flatpak cannot open them at all.
- **Other DNS providers.** Run any ACME client (certbot, acme.sh, lego) yourself and
  point `DMBOARD_TLS_CERT` and `DMBOARD_TLS_KEY` at the files it writes. DM Board
  reloads them within seconds of a renewal, without a restart.
- One name per certificate; wildcard names are not supported.

### Port 443

Port 8420 is the default and needs nothing from the system. Port 443 is the standard
HTTPS port, so with it addresses lose the `:8420`: `https://192.168.1.20/`, or
`https://myboard.duckdns.org/` with a Let's Encrypt certificate. Choose it under
**Settings > Start-up settings > Port**. When you save, DM Board asks the operating
system for whatever that takes, through the system's own prompt, so the system decides
and keeps the record. It then takes the port for a moment to prove it works, and only
then writes the setting. Nothing is changed if you decline. The commands are fixed;
nothing typed into the browser ends up in them.

| System | What saving does | Prompt |
| --- | --- | --- |
| macOS | Nothing for the port: macOS has let ordinary programs use ports below 1024 since 10.14, but [only on every network interface at once](https://developer.apple.com/forums/thread/674179). DM Board therefore listens on all of them and itself closes any connection that does not come from the Mac, unless other devices are let in. If the macOS firewall is on, DM Board is added to the programs it lets through | Administrator password, only when the firewall is on |
| Windows | Nothing for the port: Windows lets any program use it. A Windows Firewall rule named `DM Board (port 443)` is added that lets devices on private and domain networks reach DM Board's own `node.exe` on TCP 443 | User Account Control |
| Linux | Lowers `net.ipv4.ip_unprivileged_port_start` to 443, now and in `/etc/sysctl.d/90-dm-board.conf` for later starts, and opens `443/tcp` in ufw or firewalld if one of them is running | Administrator password (polkit) |

Things to know:

- **Linux: the setting is not limited to DM Board.** It lets every program of every
  user on that computer listen on ports 443 to 1023. Linux has no narrower switch that
  works for a Flatpak: file capabilities are ignored inside the sandbox.
- **Linux: the Flatpak has to be allowed to ask.** The sandbox has network access and
  nothing else, so it cannot raise the password prompt. Either allow it to start
  programs on the host, the same opt-in that lets it pick your browser, and start DM
  Board again:

  ```sh
  flatpak override --user --talk-name=org.freedesktop.Flatpak com.dmboard.DMBoard
  ```

  or run the commands yourself and then choose 443 in Settings (DM Board finds the port
  usable and saves it):

  ```sh
  echo 'net.ipv4.ip_unprivileged_port_start=443' | sudo tee /etc/sysctl.d/90-dm-board.conf
  sudo sysctl -w net.ipv4.ip_unprivileged_port_start=443
  sudo ufw allow 443/tcp comment 'DM Board'      # only if ufw is on
  ```

- **AppArmor needs no change.** With the limit lowered, taking port 443 asks for no
  capability, and AppArmor's network rules go by kind of socket, not by port, so a
  profile that lets DM Board listen on 8420 lets it listen on 443. DM Board checks
  rather than assumes: if the port is still refused and the process is held to an
  enforced profile, the message names that profile and the rules it needs
  (`network inet stream,` and no denial of `capability net_bind_service,`).
- **Windows has no ACL to set.** URL reservations (`netsh http add urlacl`) belong to
  the system's HTTP service, which DM Board does not use. If the network is marked
  Public in Windows, the rule does not apply: mark it Private. If no prompt appears,
  look for a flashing shield in the taskbar.
- **macOS: a port scan from the network sees port 443 open** even while other devices
  are kept out, because the connection is accepted and then closed without an answer.
- **Only 443.** Other ports below 1024 are not accepted. If 443 is taken by another
  program, the next nine are tried as usual.

To undo it, choose another port, and then:

```sh
# Linux
sudo rm /etc/sysctl.d/90-dm-board.conf && sudo sysctl -w net.ipv4.ip_unprivileged_port_start=1024
sudo ufw delete allow 443/tcp
# Windows, in an administrator PowerShell
Remove-NetFirewallRule -DisplayName "DM Board (port 443)"
# macOS, only if the firewall step ran: remove "node" under
# System Settings > Network > Firewall > Options
```

### A machine that is only a client

On a computer that should open somebody else's board instead of starting its own,
install the package and put the server's address in `config.env`:

```sh
DMBOARD_SERVER=https://192.168.1.20:8420
```

Starting DM Board on that computer then only opens the browser at that address, using
the same Firefox, Chrome, default order. No server is started and no data is stored
there. A bookmark in the browser does the same job.

### A server with no screen

The server does not need a desktop. With the Flatpak:

```sh
# Listen on the network, and do not try to open a browser.
mkdir -p ~/.var/app/com.dmboard.DMBoard/data/dm-board
cat > ~/.var/app/com.dmboard.DMBoard/data/dm-board/config.env <<'EOF'
DMBOARD_HOST=0.0.0.0
DMBOARD_BROWSER=none
EOF

flatpak run com.dmboard.DMBoard    # stays in the foreground; Ctrl-C stops it
```

From source, on Linux, macOS or Windows:

```sh
npm ci && npm run build
mkdir -p ~/dm-board-data && cd ~/dm-board-data    # the server keeps its data in the current folder
HOST=0.0.0.0 PORT=8420 node /path/to/dm-board/dist/index.cjs
```

On Windows PowerShell, set the variables first:
`$env:HOST="0.0.0.0"; $env:PORT="8420"; node C:\path\to\dm-board\dist\index.cjs`.

The start-up output names the address and the access code:

```
serving on 0.0.0.0:8420
this machine: https://127.0.0.1:8420/
other devices: https://192.168.1.20:8420/
access code for other devices: K7QM-4XPD
```

To keep it running on a Linux machine, a systemd user service is enough. Save this
as `~/.config/systemd/user/dm-board.service`, adjusting the two paths:

```ini
[Unit]
Description=DM Board
After=network-online.target

[Service]
WorkingDirectory=%h/dm-board-data
Environment=HOST=0.0.0.0
Environment=PORT=8420
ExecStart=/usr/bin/node %h/dm-board/dist/index.cjs
Restart=on-failure

[Install]
WantedBy=default.target
```

```sh
systemctl --user daemon-reload
systemctl --user enable --now dm-board   # start now and at every login
loginctl enable-linger "$USER"           # keep it running while you are logged out
journalctl --user -u dm-board -n 20      # read the address and the access code
```

### Behind a reverse proxy

If you put the server behind nginx, Caddy or similar on the same machine, every
request reaches DM Board from `127.0.0.1`. Requests that carry forwarding headers
(`X-Forwarded-For`, `Forwarded`) are never treated as local, but not every proxy adds
them, so set `DMBOARD_ACCESS=strict`. Every browser then needs the access code,
including one on the server. Let the proxy handle HTTPS and set `DMBOARD_TLS=off`.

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

The start-up settings are on the **Settings** screen under **Start-up settings**:
drop-down menus for the browser and for who needs the access code, check boxes for
network access and HTTPS, and a menu for the port (8420, 443 or one typed by hand), text fields for the certificate paths and a
custom browser. Each field has **Use the default**.

- Changes are saved to `config.env` in the data folder and take effect the next time
  DM Board starts. The panel says when a restart is pending and has a button to quit.
- They can only be changed in a browser on the machine that runs DM Board, and only in
  the installed app. Other devices see the values but cannot edit them, because one of
  the fields names the program to start as the browser. With `DMBOARD_ACCESS=strict`
  the panel is read-only as well.
- Putting an address in **Use a DM Board on another machine** turns this machine into
  a client only. Its own board, and with it this panel, no longer opens; remove the
  `DMBOARD_SERVER` line from `config.env` by hand to go back.
- The Let's Encrypt settings stay under **Settings > Other devices**.

The same file can be written by hand, one setting per line. Everything is optional,
and comments and lines the panel does not know are kept when it saves.

```sh
DMBOARD_PORT=8420       # first port to try; the next nine are tried if it is busy
                        # 443 is the only port below 1024 that is accepted, see "Port 443"
DMBOARD_HOST=127.0.0.1  # 0.0.0.0 makes this machine a server for other devices
DMBOARD_BROWSER=auto    # auto | firefox | chrome | default | none
                        # or a bundle id (macOS) / full path to a browser (Windows, Linux)
DMBOARD_SERVER=         # https://address:8420 of a DM Board on another machine:
                        # this machine then only opens a browser there
DMBOARD_ACCESS=code     # code:   other devices need the access code (default)
                        # strict: every browser needs it, this machine included
                        # open:   nobody needs it. Only for a network you fully control
DMBOARD_TLS=auto        # auto: HTTPS, on this computer and for other devices, with a
                        #       self-made certificate; plain HTTP is sent on to HTTPS
                        # off:  plain HTTP only, for use behind a reverse proxy that
                        #       adds HTTPS itself
DMBOARD_TLS_CERT=       # path to your own certificate (PEM), with DMBOARD_TLS_KEY
DMBOARD_TLS_KEY=        # path to its private key (PEM)

# A trusted certificate from Let's Encrypt (optional, see the section of that name).
# Settings made here cannot be changed in the Settings screen.
DMBOARD_ACME_DOMAIN=            # public name, for example myboard.duckdns.org
DMBOARD_ACME_CHALLENGE=         # duckdns | cloudflare | http
DMBOARD_ACME_DNS_TOKEN=         # DuckDNS token or Cloudflare API token
DMBOARD_ACME_AGREE_TOS=         # yes: you agree to the Let's Encrypt Subscriber Agreement
DMBOARD_ACME_EMAIL=             # optional, for the Let's Encrypt account
DMBOARD_ACME_SET_ADDRESS=       # yes: point a DuckDNS name at this machine's network address
DMBOARD_ACME_DIRECTORY=production   # production | staging | https:// address of another ACME service
DMBOARD_ACME_HTTP_PORT=80       # port opened for the http proof
```

Port 8420 is used because 5000 and 7000 are taken by AirPlay Receiver on macOS.

`DMBOARD_HOST` in `config.env` and the switch under **Settings > Other devices** do
the same thing. When the file sets it, the switch is locked and says so.

The self-made certificates are kept in `tls/` inside the data folder. The one for
this computer's own browser names `localhost` and `127.0.0.1` and is only replaced
shortly before it runs out. The one for other devices names the
machine's host name and its network addresses, and it is replaced automatically when
those change, which means other devices see the warning again after the server gets
a new address. Give the server a fixed address in your router to avoid that.

## Security and privacy

- **By default the server listens on `127.0.0.1` only**, so nothing outside your
  computer can reach it. It also rejects requests whose `Host` header is not a local
  name, which stops another website from reaching the board through your browser by
  pointing its own name at `127.0.0.1`.
- **Requests that change anything must come from the board's own pages.** A request
  whose `Origin` does not match the address it was sent to is refused.
- **Other devices need the access code.** It is eight letters and digits, made at
  random on first use, and stored in `data.db`. A device that enters it gets a
  session cookie (`HttpOnly`, `SameSite=Strict`, and `Secure` over HTTPS) that lasts
  180 days. Only a hash of each session is stored. Wrong codes are rate limited.
- **Everyone with the access code has full control**, including the Settings screen,
  your uploads and the linked D&D Beyond account. Give it to people you would hand
  the laptop to. Players get the **player code** instead, which opens the player page
  and nothing else; the server refuses everything else for those devices.
- **Fog of war hides the map on screen, not on the wire.** A player's browser
  receives the whole image of the map on the table and draws the fog over it, so
  someone who digs through the browser's developer tools could see under the fog.
  Maps that are not on the table are not sent to players at all.
- **Everything a browser sends goes over HTTPS**, on the server's own computer too.
  Plain HTTP answers three things: a redirect to HTTPS, the launcher's "are you
  running" and "stop" requests on `127.0.0.1`, and the Let's Encrypt proof when that
  is set up. Before version 1.3.2 the dashboard on the server's own computer used plain
  HTTP, which stayed inside that computer, but the server also answered plain HTTP on
  its network address, so a device that opened `http://` instead of `https://` sent
  its access code unencrypted. That is closed.
- **HTTPS uses a self-made certificate.** It encrypts the
  connection but cannot prove to a browser that the server is really yours, which is
  why browsers warn. On a home network that is an acceptable trade. For a
  certificate browsers trust, see
  [A trusted certificate from Let's Encrypt](#a-trusted-certificate-from-lets-encrypt),
  or supply your own with `DMBOARD_TLS_CERT` and `DMBOARD_TLS_KEY`.
- **The Let's Encrypt option talks to outside services**: the certificate service, and
  DuckDNS or Cloudflare for the DNS proof. Nothing is sent to them unless you set it
  up. The DNS token and the certificate's private key stay in the data folder, the key
  readable only by your user account on macOS and Linux.
- **Stopping the server** takes either a browser on the server itself or the
  launcher, which proves itself with a token from `server.token` in the data folder.
  That file is created at each start. On macOS and Linux only your user account can
  read it; on Windows it sits in your own profile folder.
- DM Board sends nothing anywhere except to D&D Beyond, and only when you link an
  account, sync the compendium, refresh the party or open an entry whose artwork is
  not cached yet. There is no telemetry and there are no analytics.
- The D&D Beyond session cookie and the access code are stored unencrypted in
  `data.db`. Anyone who can read your data folder can read them. The cookie is never
  sent to a browser.
- **Never commit or share your data folder.** `data.db`, `uploads/`, `tls/`,
  `server.token` and `.env` files are listed in `.gitignore` for that reason.
- This code has not had a security review. See the notice at the top.

## Run from source

Requirements: Node.js 20 or 22, npm and git. A C++ toolchain is only needed if no
prebuilt SQLite module exists for your platform. The same commands work on macOS,
Windows and Linux.

```sh
git clone https://github.com/r0bm3/dm-board.git
cd dm-board
npm ci            # install dependencies exactly as locked

npm run dev       # development server with hot reload on http://127.0.0.1:5000
npm run check     # TypeScript type check
npm run build     # production build into dist/
npm start         # run the production build on https://127.0.0.1:5000

node script/desktop/server-check.mjs   # after a build: checks both layouts end to end
```

Environment variables read by the server:

| Variable | Default | Meaning |
| --- | --- | --- |
| `PORT` | `5000` | Port to listen on |
| `HOST` | `127.0.0.1` | Address to bind. `0.0.0.0` lets other devices connect |
| `DMBOARD_ACCESS` | `code` when built, `open` under `npm run dev` | Who needs the access code: `open`, `code` or `strict` |
| `DMBOARD_TLS` | `auto` when built, `off` under `npm run dev` | `off` disables HTTPS and the redirect to it |
| `DMBOARD_TLS_CERT`, `DMBOARD_TLS_KEY` | | Your own certificate and key (PEM files), reloaded when they change |
| `DMBOARD_ACME_*` | | Let's Encrypt settings, as listed under [Configuration](#configuration) |
| `DMBOARD_PACKAGED` | | `1` when started by a desktop launcher |
| `DMBOARD_LOG` | | Path of the log file, shown in Settings |
| `BETTER_SQLITE3_BINDING` | | Path to a specific native SQLite module |

The desktop launchers translate `DMBOARD_PORT` and `DMBOARD_HOST` from `config.env`
into `PORT` and `HOST`, and pass the other `DMBOARD_` settings through unchanged.

The server writes `data.db`, `uploads/`, `tls/` and `server.token` into its working
directory. `npm run dev` skips the access code, so keep it on `127.0.0.1`.

## Project layout

```
client/                React front end (Vite, Tailwind, shadcn/ui, wouter hash routing)
  src/pages/           Maps, Party, PlayerView, Settings and the simple page wrappers
  src/components/      Sounds, Timers, Dice, Initiative, Compendium, MapStage, Shell,
                       TokenActions and MapFx (a token's actions and their animations),
                       AccessGate (the access-code prompt), ConfigPanel (start-up
                       settings), ThemePanel (appearance)
  src/lib/             audio engine, dice parser, event tables, scenes, sound pack index
  src/data/            sounds.json: the sound pack with per-file credits
  public/packs/        the bundled audio files
server/                Express server
  index.ts             start-up, logging, shutdown
  platform.ts          everything that differs between macOS, Windows and Linux:
                       data folder, signals, file locks, network addresses, quit token
  network.ts           same-machine and separate-machine modes: binding, HTTP and
                       HTTPS on one port, certificate, access code, sessions
  lowport.ts           port 443: the system's own prompt, firewall rules
  theme.ts             appearance: stores the theme and serves it as CSS
  config.ts            start-up settings: reads, checks and rewrites config.env
  routes.ts            REST API (assets, events, party, scenes, storage)
  table.ts             the shared table: map, fog, tokens, shared audio, pings, and
                       the event stream that keeps the player pages current
  storage.ts           SQLite access through better-sqlite3 and Drizzle
  sheet.ts             what a token can do: actions from a D&D Beyond character or a
                       compendium stat block, and the animation each one gets
  ddb.ts               D&D Beyond session, campaigns and characters
  compendium.ts        D&D Beyond compendium sync and full-text search
shared/schema.ts       database tables and shared types
shared/theme.ts        the theme: its fields, the colour sets, and the CSS made from them
script/                packaging and tests (see below)
  desktop/launcher.cjs     launcher for Windows and Linux
  macos/launch.sh          launcher for macOS
  macos/launcher.c         the macOS app in the Dock; windows/stub.c is the Windows
                           notification-area icon
  icons/make-icons.py      draws the d20 icon and writes every icon file from it
  desktop/server-check.mjs server checks for both layouts, on any system
  desktop/browser-smoke.mjs  walk-through in a real Firefox or Chrome
  ci/                      tests run against the installed packages on each system
.github/workflows/     builds the packages and tests them on each operating system
docs/images/           the screenshots in this file
PACKAGING.md           how the three packages are built and how they start
LICENSE                GNU General Public License, version 3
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

**On your own Mac**, in Terminal:

```sh
xcode-select --install            # once, if the Command Line Tools are not installed yet
git clone https://github.com/r0bm3/dm-board.git
cd dm-board
script/macos/build-on-mac.sh --install
```

That builds `release/DM-Board-<version>-macOS.dmg` and, with `--install`, puts
**DM Board** into Applications. It uses Node.js 20 or later if you have it and
otherwise downloads a private copy into the checkout; nothing is installed
system-wide. An app built on the Mac it runs on has no download flag, so it opens
without the "unidentified developer" prompt.

**All three packages, on Linux**

All three packages are built on Linux, including the macOS disk image and the Windows
installer. `PACKAGING.md` has the details; in short:

```sh
npm ci
script/macos/package-macos.sh       # release/DM-Board-<version>-macOS.dmg
script/windows/package-windows.sh   # release/DM-Board-<version>-Windows-x64-Setup.exe
script/linux/package-flatpak.sh     # release/DM-Board-<version>-Linux-x86_64.flatpak
```

The workflow in `.github/workflows/packages.yml` installs the tools these scripts
need on Ubuntu 24.04 (zig, NSIS, rcodesign, hfsprogs, libdmg-hfsplus, flatpak-builder),
builds the packages, and tests them. Start it from **Actions > Packages > Run
workflow**, or push a tag such as `v1.2.0` to also publish a release with the three
files attached.

GitHub does not charge for standard hosted runners in public repositories, so the
workflow costs nothing to run here. In a private fork it draws on that account's
included Actions usage.

## What has been tested

Everything below is automated and runs from the workflow on GitHub's own machines.
A release is only created when all of it passes, and the results for any commit are
on the repository's [Actions](../../actions) page.

**Where each package is installed and started**

| Job | Machine | What it does |
| --- | --- | --- |
| macOS, Apple Silicon | `macos-26` | Verifies and mounts the disk image, copies the app to Applications, checks the seal with Apple's `codesign`, launches it, checks the native stub runs for that CPU and stays in the Dock list of running apps, a second launch reopens the dashboard, quitting the app the way the Dock does stops the server, relaunches, then repeats the launch as a network server |
| macOS, Intel | `macos-15-intel` | The same, on an Intel Mac |
| Windows | `windows-2025` | Silent install without administrator rights, shortcuts and apps-list entry, launch, the notification-area icon stays while the server runs, second launch, quit from the icon, network server mode, client-only mode, upgrade over a running copy, uninstall |
| Built on a Mac | `macos-26` | Runs `script/macos/build-on-mac.sh` with a private copy of Node.js, then puts the disk image it produced through the same install-and-run test |
| Linux | `ubuntu-24.04` | Installs the Flatpak bundle for the current user with the runtime from Flathub, checks the sandbox permissions, launch, second launch, quit, network server mode inside the sandbox, uninstall |

**Server checks, on every one of those machines and with the Node.js that ships in
the package** (`script/desktop/server-check.mjs`)

- HTTPS on the same machine: `https://127.0.0.1` answers with a certificate that names
  only `127.0.0.1` and `localhost`, a browser asking for the page over plain HTTP is
  sent to HTTPS, and that certificate stays the same when network access is switched
  on. From the network address, plain HTTP gives a redirect and nothing else, and a
  code sent that way is refused. With `DMBOARD_TLS=off` there is no redirect.
- Port 443: choosing it in the start-up settings asks the system for what that takes,
  and the server then answers at `https://127.0.0.1/`. On Linux a `sudo` that needs no
  password stands in for the password prompt, on the build machine and, through
  `flatpak-spawn`, inside the Flatpak sandbox with AppArmor enabled; on Windows the
  real request runs, on a machine where User Account Control is off, and the firewall
  rule is looked up afterwards; on macOS the test also checks that the Mac's network
  address is not answered while other devices are kept out.
- Same machine: listens on `127.0.0.1` only, no code needed, audio uploads are stored
  and play back with seeking, and another website's name for `127.0.0.1` or another
  site's `POST` is refused.
- Separate machines: after network access is switched on while running, the server
  answers on the machine's network address over HTTPS with a certificate that names
  that address, closes every data route to a device without the code, refuses wrong
  codes and slows down repeated ones, signs a device in with the right code, lets it
  upload and stream audio, and does not let it stop the server. Requests relayed by a
  proxy are not treated as local.
- Restart: the server stops cleanly on a signal, and the setting, the certificate
  and signed-in devices are still there afterwards. A new code signs devices out.
- Configuration: `HOST=0.0.0.0`, `DMBOARD_ACCESS=strict` and `DMBOARD_TLS=off` behave
  as documented.
- Appearance: a saved theme comes back as CSS, the background image is stored, values
  that are not a hex colour or are out of range are refused, a device without the
  code cannot read or change the theme, and a player's device cannot change it.
- Start-up settings: values are read from `config.env`, bad values are refused field
  by field, a save keeps comments and unknown lines, defaults are removed from the
  file, and another device or a server that is not the installed app cannot edit.

**Let's Encrypt option** (`script/desktop/acme-check.mjs`), on the build machine and on
the macOS and Windows machines with the shipped Node.js. The certificate service is
[Pebble](https://github.com/letsencrypt/pebble), the ACME test server published by
Let's Encrypt, with its companion DNS server; DuckDNS and Cloudflare are replaced by
small stand-ins that accept the same requests. Checked: settings are refused without
the agreement, for private names and for addresses; a certificate is issued through
each of the three proofs and verifies against the issuer's root; it is served only to
connections that ask for the name while numeric addresses keep the self-made one; the
DNS record is removed afterwards; the token is never sent to a browser; the private
key is readable by its owner only; a restart reuses the stored certificate; a
requested renewal and an automatic renewal at two thirds of the lifetime take effect
without a restart; a failure is reported, keeps the previous certificate in place and
is not retried within the hour; an account the service has forgotten is registered
again; and certificate files written by another client are reloaded when replaced.

**Browser walk-through** (`script/desktop/browser-smoke.mjs`), in Firefox and in
Google Chrome on Linux: every screen renders, a scene starts and its sounds are
fetched and play, **Stop all** silences it, a dice formula rolls, Firefox offers its
output chooser and Chrome lists outputs after the microphone prompt, and there are no
script errors. Then the split layout: a new device gets the code prompt, a wrong code
is turned away, the right one opens the board, a scene plays on the second device,
the device stays signed in after a reload, the player link signs a device in, and
a device without the code sees nothing but the prompt.

**Launchers** (`script/macos/test-launcher.sh`, `script/desktop/test-launcher.sh`):
first and second launch, browser order (Firefox, Chrome, default), a browser that is
slow to start, updates, quit, a busy port, `config.env`, server and client-only
modes, and a damaged install.

**What this does not show**

- **The real Let's Encrypt, DuckDNS and Cloudflare.** No certificate has been
  requested from Let's Encrypt itself, because that needs a real domain name and
  account. The protocol is the same one Pebble speaks, but real-world DNS delays, rate
  limits and the two DNS providers' live services are not exercised, and no browser
  has been shown opening the board with a publicly trusted certificate.
- **Clicking the icons.** On macOS the test asks the app to quit with an Apple event,
  which is what the Dock sends; on Windows it sends the icon's window a close message.
  Nobody clicked the Dock icon or the notification-area menu, and neither has been
  looked at on a real desktop.
- **How a theme looks.** The appearance panel was run in Firefox and Chromium on Linux
  (modes, colour sets, a typed colour, the image, save and reload), and a few screens
  were looked at in light mode and over an image. Not every screen was inspected in
  every combination, and colours you choose yourself can be hard to read; the panel
  only warns when the text is close to the background.
- **The start-up settings screen in the packages.** It was run in Firefox and Chromium
  on Linux against a server in packaged mode, not inside each installed package.
- **Windows 10 and 11.** The Windows job runs on Windows Server 2025, which shares
  their core but is not the desktop edition.
- **Two physical machines.** "Another device" in these tests is the same machine
  connecting to its own network address. The server cannot tell the difference, but
  routers, Wi-Fi isolation and firewalls on a real network are not exercised.
- **The certificate warning.** The tests tell the HTTP client and the browser to
  ignore certificate errors; nobody clicked through the warning page, on the server's
  own computer or on another device.
- **The prompts for port 443.** No polkit, User Account Control or macOS password
  dialog was shown or answered: the tests replace or bypass them as described above.
  The ufw and firewalld steps and the macOS firewall step did not run at all, because
  none of those firewalls is switched on on the test machines. The Flatpak test runs
  on Ubuntu with `kernel.apparmor_restrict_unprivileged_userns=0`, which it needs to
  start any Flatpak there; no machine with a restrictive AppArmor profile around DM
  Board was tried.
- **Gatekeeper and SmartScreen prompts.** The macOS test clears the download flag
  the documented way, and the Windows test installs silently. The warning dialogs
  themselves cannot be automated.
- **Sound hardware.** The runners have no speakers. Playback is checked by the
  browser's audio state, not by ear, and output selection over USB-C, HDMI or AirPlay
  is not covered.
- **Stock Firefox.** The walk-through uses the Firefox build that Playwright
  provides, which is not identical to the Firefox you download.
- **Linux Mint itself.** The Flatpak is tested on Ubuntu 24.04, which Mint 22 is
  built on.
- **D&D Beyond.** Nothing in the automated tests signs in to D&D Beyond.

## Known limits

- **Unsigned packages.** There is no Apple Developer ID, no notarization and no
  Windows code-signing certificate, so the first-launch warnings described under
  [Install](#install) cannot be avoided without paying for certificates.
- **Actions on the map are a best effort.** The lists are read from the D&D Beyond
  sheet and from compendium stat blocks, which are written for people. Expect a
  missing or oddly named entry now and then, above all for homebrew, for class
  features that change an attack, and for monsters whose marker is not named after
  them. The animation is chosen from the action's range, area and damage type, so it
  can be the wrong shape. Nothing is rolled and no hit points change. Characters
  added by hand have only the five quick effects. This was checked in
  desktop Firefox and Chromium with three public D&D Beyond characters and the free
  compendium, not with a full campaign or on real phones.
- **Full screen on iPhone.** Safari on iPhone does not let a page go full screen, so
  the button is not shown there; the player page already uses the whole window.
- **No tray icon on Linux.** The Flatpak has menu entries to open the dashboard and to
  quit, but nothing in the panel while it runs.
- **Start-up settings need a restart** and can only be changed on the machine that
  runs DM Board.
- **A certificate warning on your own computer.** The dashboard is served over HTTPS
  with a certificate DM Board makes itself, so each browser warns once (Chrome repeats
  it now and then). DM Board does not add its certificate to the system's trusted
  list.
- **Devices that cannot accept a self-made certificate**, such as some TV browsers,
  can no longer use plain HTTP instead. Use
  [a Let's Encrypt certificate](#a-trusted-certificate-from-lets-encrypt) for those.
- **Port 443 on Linux** changes a setting for the whole computer, and the Flatpak can
  only ask for it after an opt-in. See [Port 443](#port-443).
- **No automatic updates.** Install a newer package over the old one. Your data is kept.
- **Windows on ARM and Linux on ARM** are not built.
- **D&D Beyond** access is unofficial and can break whenever their site changes. The
  session cookie expires and has to be pasted again when it does.
- **Let's Encrypt** needs a public domain name, issues for one name (no wildcards),
  and has built-in DNS proofs for DuckDNS and Cloudflare only. Renewal happens only
  while DM Board is running. See
  [A trusted certificate from Let's Encrypt](#a-trusted-certificate-from-lets-encrypt).
- **One DM, one board.** There is one access code and no separate accounts, and two
  browsers editing the same thing at once will overwrite each other.
- **Sound follows the browser.** Audio plays on the device that pressed the button.
  The server cannot play sound on its own speakers for a remote browser.
- **The player page was tested in desktop Chromium only**, with a phone-sized window
  and mouse input standing in for touch. It has not been run on a real phone or
  tablet, in Safari on iOS, or with several real players at once, and shared audio
  was checked by confirming the player's browser loads the sounds, not by listening.
- **The two-machine layout was tested on one machine**, by connecting to the server
  through its network address. See [What has been tested](#what-has-been-tested).
- **AirPlay** has no direct sender in Firefox or Chrome. Select the AirPlay device as
  the system's sound output instead.
- **The Crooked Moon and Curse of Strahd scenes** were assembled from each book's
  chapter and location names with general-purpose horror audio. They are a starting
  point to edit, not official material. Curse of Strahd has new music but shares the
  ambience and one-shot sounds of the folk-horror pack; Kevin MacLeod publishes music,
  not sound effects.

## Troubleshooting

**The browser says the connection is not secure, on the computer DM Board runs on.**
Expected the first time: see [Same machine](#same-machine).

**DM Board no longer starts after port 443 was chosen.** Something else has taken the
port, or the system setting was undone. `server.log` in the data folder says which.
Set `DMBOARD_PORT=8420` in `config.env`, start DM Board, and choose 443 again in
Settings if you still want it.

**The app starts but no browser opens.** Open `https://127.0.0.1:8420/` by hand. The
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

**Another device cannot connect.** Check that **Settings > Other devices** is switched
on, that both devices are on the same network, and that the address starts with
`https://`. Then check the firewall on the server (see
[Separate machines](#separate-machines)). Guest Wi-Fi networks often stop devices
from seeing each other.

**The browser says the connection is not private.** Expected for the self-made
certificate. Choose **Advanced** and continue. It appears again when the server's
address changes.

**"Too many wrong codes."** Wait ten minutes, or restart DM Board on the server.

**I lost the access code.** It is shown under **Settings > Other devices** in a browser
on the server, and written to the log at every start while network access is on.

**Something else.** Look at the log listed under
[Where your data lives](#where-your-data-lives). It records every start, the port, and
any error the server reported.

## Sounds and credits

The bundled pack contains 74 files:

- 28 music tracks by Kevin MacLeod (incompetech.com), licensed under
  [Creative Commons Attribution 4.0](https://creativecommons.org/licenses/by/4.0/).
- 46 ambience, creature, foley and stinger sounds from
  [Freesound](https://freesound.org) contributors, released under
  [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).

Every file is listed with its title, author, source link and licence in
[CREDITS.md](CREDITS.md), together with the campaigns, typefaces, icons and software
DM Board builds on. The same list is in `client/src/data/sounds.json` and in the
app under **Soundboard > Credits & licenses**. If
you redistribute the pack, keep the attribution for the CC BY tracks.

The desktop packages also include Node.js and better-sqlite3; their licences are in
the `LICENSES` folder of each package.

## Licence and trademarks

DM Board is free software: you can redistribute it and modify it under the terms of
the **GNU General Public License, version 3 or (at your option) any later version**,
as published by the Free Software Foundation. The full text is in [`LICENSE`](LICENSE).

DM Board is distributed in the hope that it will be useful, but **without any
warranty**; without even the implied warranty of merchantability or fitness for a
particular purpose. See the licence for details.

In practice: you may use, study, change and share it. If you distribute it, changed
or not, you have to do so under the same licence and make the source available.

What the licence does not cover:

- **The bundled sounds** keep their own licences (CC0 1.0 and CC BY 4.0), listed
  under [Sounds and credits](#sounds-and-credits).
- **Node.js and the npm dependencies** keep theirs. They are permissive licences (MIT,
  ISC, BSD, Apache 2.0) that allow distribution together with GPL software.
- **Anything you sync from D&D Beyond.** That content belongs to its publishers, is
  stored only in your own data folder, and is not part of this repository.

DM Board is an unofficial fan project. It is not affiliated with, endorsed by or
sponsored by Wizards of the Coast, D&D Beyond or the publishers of *The Crooked Moon*.
Dungeons & Dragons, D&D Beyond, *Curse of Strahd*, *The Deck of Many Things* and *The
Book of Many Things* are trademarks of Wizards of the Coast LLC. *The Crooked Moon* is the property
of its publisher.

The built-in event tables contain one-line summaries of card effects, written for
this project, from the *Deck of Many Things* (which is in the System Reference
Document 5.1) and from *The Book of Many Things* (which is not). The Crooked Moon
and Curse of Strahd campaign presets contain scene names based on those books'
chapters and locations. No
rulebook text is reproduced. If you are a rights holder and want something removed,
open an issue.

## Donate

DM Board is free and takes no donations. If you want to give something back, give it
to the people whose work it leans on.

The **Donate** button in the sidebar (the heart in the header on a phone) asks who you
want to support, with a check box each, and then sends your browser to their own pages:

- **Kevin MacLeod**, who wrote and recorded all the bundled music:
  [his donation page](https://incompetech.com/donate.html).
- **Freesound**, the free library the ambience and effect sounds were shared on:
  [its donation page](https://freesound.org/donations/donate/).
- **Each of the 46 sound contributors**, under "The 46 sound contributors, one by one".
  Freesound has no donations to one person, so each name opens that person's own
  Freesound page. The names and links are in [CREDITS.md](CREDITS.md).
- **Legends of Avantris**, the makers of The Crooked Moon:
  [their YouTube channel](https://www.youtube.com/@LegendsofAvantris).
- **Wizards of the Coast**, the publisher of Curse of Strahd and Dungeons & Dragons,
  which takes no donations: [the official D&D site](https://www.dungeonsanddragons.com/).
- **Lucide**, the icons: [its Open Collective page](https://opencollective.com/lucide-icons).
- **Indian Type Foundry** (Satoshi and Gambetta) and **JetBrains** (JetBrains Mono),
  the typefaces, which take no donations: [Fontshare](https://www.fontshare.com/) and
  [the JetBrains Mono page](https://www.jetbrains.com/lp/mono/).

Each name links to a donation page where there is one and to the creator's main page
where there is not. Nothing is ticked to begin with, and a browser may open only the
first page by itself; the rest are then listed as links to click. It is a redirect and
nothing more: DM Board handles no payments and is not affiliated with any of them.
The software DM Board is built with is credited in [CREDITS.md](CREDITS.md).
