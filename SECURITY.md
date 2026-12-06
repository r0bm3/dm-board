# Security

## Reporting a problem

Please do not open a public issue for a security problem. Report it privately instead:
<https://github.com/r0bm3/dm-board/security/advisories/new>

Say which version you use, which system (macOS, Windows, Linux Flatpak or from source),
and how to reproduce it. You should get a reply within a week.

## Supported versions

Only the [latest release](https://github.com/r0bm3/dm-board/releases/latest) gets fixes.

## What matters most here

DM Board runs a small web server on the game master's computer and can be opened to
other devices on the network. Reports about the following are especially welcome:

- reaching the dashboard or its data without the access the game master chose
- the HTTPS and Let's Encrypt set-up, and the step that asks the system for port 443
- files uploaded as maps or sounds
- the stored D&D Beyond session

## How the downloads are made

Every package on the releases page is built by the workflow in
`.github/workflows/packages.yml` from the tagged commit, and each release carries a
`SHA256SUMS.txt` to check a download against. The packages are not code signed; see
the README for what that means when installing.
