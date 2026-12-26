# GitFerry

**English** · [Português (Brasil)](README.pt-BR.md)

**Sync and back up your Obsidian vault with a private GitHub repository.** It works the same on desktop and mobile (Windows, macOS, Linux, iOS, Android), and you don't need to install Git.

Your vault lives in a GitHub repository you own. Every device syncs through that repository, which also keeps a full history of every change. GitFerry focuses on one host, GitHub, so that every feature can be tested end to end, and treats security and data safety as the main features.

> **Status: 0.1.1-beta.13, in validation.** GitFerry is a continuation of [Vault Sync for Git](https://github.com/x-o-r-r-o/vault-sync-git) by Fadi (MIT), reduced to GitHub only and being hardened. Expect changes before 1.0.

## Highlights

- **No Git install.** No `git` binary and no `.git` folder: the plugin talks to the GitHub API, so it works the same on every device.
- **Atomic syncs.** Every sync is one commit, and the branch only moves forward (fast-forward), so two devices never overwrite each other's push.
- **Real merging.** Edits from two devices are merged line by line; canvases and frontmatter merge by structure. When the same lines change, both versions are kept, or you pick change by change.
- **Safe by default.** Edits win over deletions, deleted files go to the trash, a delete guard stops mass deletions, a note you're editing is never overwritten, and you're warned when another sync tool runs on the same vault.
- **Backups and history.** Restore a file, a folder or the whole vault to any earlier point, recover deleted files, and follow a note's history back through renames.
- **See before you sync.** Changed lines are marked in the editor, with one-click revert and *who last changed this line*. Review pending changes with diffs, and check everything in the **Sync status** panel: what is happening now, when the next sync runs, what the last one did, and why a file was skipped.
- **Private by design.** Optional end-to-end encryption: GitHub only stores unreadable data, including file names. Your token is bound to `api.github.com` and never sent anywhere else.
- **Fits every device.** Sync only some folders on a phone, keep big attachments in the repository until you need them, add a new device with a QR code, and use it in 8 languages.

## Install

> **Beta.** Every GitFerry release so far is a **pre-release** for testing, marked *Pre-release* on GitHub. Keep a backup of your vault, try it on a test vault first, and expect changes before 1.0. Windows is not tested yet. Until `0.1.1` ships, updates only raise the beta number: `0.1.1-beta.1`, `0.1.1-beta.2`, `0.1.1-beta.3`, `0.1.1-beta.4`, `0.1.1-beta.5`, `0.1.1-beta.6`, `0.1.1-beta.7`, `0.1.1-beta.8`, `0.1.1-beta.9`, `0.1.1-beta.10`, `0.1.1-beta.11`, `0.1.1-beta.12`, `0.1.1-beta.13`...

GitFerry is not in the community plugin list yet. The current version is the **0.1.1-beta.13 pre-release**: [all releases](https://github.com/lukasuvinha/GitFerry/releases) · [0.1.1-beta.13](https://github.com/lukasuvinha/GitFerry/releases/tag/0.1.1-beta.13). Each release has `main.js`, `manifest.json`, `styles.css` and `SHA256SUMS`, built and tested by the release workflow with a build provenance attestation. The plugin id is `gitferry`, so it installs next to Vault Sync for Git (`vault-sync-git`) without replacing it.

| Device | Fastest way |
|---|---|
| Android, iPhone, iPad | BRAT plugin: paste the repository link, enable |
| Linux | one terminal line (below) |
| macOS | one Terminal line (below) |
| Windows | one PowerShell line (below) |

**Before you try it:** back up your vault, turn Vault Sync for Git off on that device, and create a token for your vault repository (see the token note below). For a first test on a phone, use a new empty vault: the first sync then only downloads.

> **Token: use a classic token for now.** In our Android tests, a **fine-grained** token did not sync (nothing was uploaded), while a **classic** token worked well. If you use a fine-grained token, check both: **Repository access** → *Only select repositories* with your vault repository selected, and **Repository permissions → Contents: Read and write** (Metadata: Read is added by itself). Since `0.1.1-beta.1`, a token that can read but not write shows a notice that names the missing permission. If you use a classic token, give it only the **`repo`** scope and a **short expiration** (for example 30 days): it can reach all your repositories, so it should not live long. Revoke it on GitHub when you stop testing.

The desktop lines download the release into a temporary folder, require `SHA256SUMS` to list each of the three files, check them against it and only then copy them into `<vault>/.obsidian/plugins/gitferry/`. Change only the vault path at the start. Afterwards, reload Obsidian and turn GitFerry on under Settings → Community plugins.

`SHA256SUMS` proves the files arrived whole, not who published them, since it comes from the same place. To also check that `main.js` was built by this repository's release workflow, run `gh attestation verify main.js --repo lukasuvinha/GitFerry` on the downloaded file ([GitHub CLI](https://cli.github.com/) 2.49 or later).

### Android, iPhone and iPad (BRAT)

[BRAT](https://github.com/TfTHacker/obsidian42-brat) is a community plugin that installs plugins straight from their GitHub releases, before they are in the community list, and keeps them updated.

1. Settings → Community plugins → turn community plugins on → **Browse**, search for **BRAT** (Obsidian42 - BRAT), **Install**, then **Enable**.
2. Open the command palette and run **BRAT: Add a beta plugin for testing**.
3. Paste `https://github.com/lukasuvinha/GitFerry` and select **Add Plugin**. If BRAT asks for a version, choose `0.1.1-beta.13` (or the latest). Wait for BRAT's message.
4. Settings → Community plugins → refresh the list and turn on **GitFerry**.
5. The setup wizard opens: paste the token, pick the repository, choose **download** on the empty test vault, and run the first sync.

To update, run **BRAT: Check for updates to all beta plugins and UPDATE**, or turn on auto-update at startup in BRAT's settings. BRAT also picks up pre-releases.

### Linux

```bash
( VAULT="$HOME/path/to/vault"; V=0.1.1-beta.13; set -e; test -d "$VAULT/.obsidian" || { echo "No $VAULT/.obsidian: check the vault path"; exit 1; }; T=$(mktemp -d); cd "$T"; for f in main.js manifest.json styles.css SHA256SUMS; do curl -fsSL -o "$f" "https://github.com/lukasuvinha/GitFerry/releases/download/$V/$f"; done; for f in main.js manifest.json styles.css; do awk -v f="$f" '$2 == f && length($1) == 64 && $1 ~ /^[0-9a-f]+$/ { ok = 1 } END { exit !ok }' SHA256SUMS || { echo "SHA256SUMS does not list $f"; exit 1; }; done; sha256sum -c SHA256SUMS; D="$VAULT/.obsidian/plugins/gitferry"; mkdir -p "$D"; cp main.js manifest.json styles.css "$D/"; echo "GitFerry $V installed in $D" )
```

### macOS

```bash
( VAULT="$HOME/path/to/vault"; V=0.1.1-beta.13; set -e; test -d "$VAULT/.obsidian" || { echo "No $VAULT/.obsidian: check the vault path"; exit 1; }; T=$(mktemp -d); cd "$T"; for f in main.js manifest.json styles.css SHA256SUMS; do curl -fsSL -o "$f" "https://github.com/lukasuvinha/GitFerry/releases/download/$V/$f"; done; for f in main.js manifest.json styles.css; do awk -v f="$f" '$2 == f && length($1) == 64 && $1 ~ /^[0-9a-f]+$/ { ok = 1 } END { exit !ok }' SHA256SUMS || { echo "SHA256SUMS does not list $f"; exit 1; }; done; shasum -a 256 -c SHA256SUMS; D="$VAULT/.obsidian/plugins/gitferry"; mkdir -p "$D"; cp main.js manifest.json styles.css "$D/"; echo "GitFerry $V installed in $D" )
```

### Windows (PowerShell)

Open PowerShell (Start → type `PowerShell`) and paste:

```powershell
& { $VAULT = "$HOME\Documents\MyVault"; $V = "0.1.1-beta.13"; $ErrorActionPreference = "Stop"; $ProgressPreference = "SilentlyContinue"; if (-not (Test-Path (Join-Path $VAULT ".obsidian"))) { throw "No $VAULT\.obsidian: check the vault path" }; $T = Join-Path ([IO.Path]::GetTempPath()) ([guid]::NewGuid()); New-Item -ItemType Directory $T | Out-Null; foreach ($f in "main.js","manifest.json","styles.css","SHA256SUMS") { Invoke-WebRequest -UseBasicParsing "https://github.com/lukasuvinha/GitFerry/releases/download/$V/$f" -OutFile (Join-Path $T $f) }; $S = @{}; foreach ($l in Get-Content (Join-Path $T "SHA256SUMS")) { $h, $n = $l -split "\s+", 2; if ($n) { $S[$n] = $h } }; foreach ($f in "main.js","manifest.json","styles.css") { if (-not $S.ContainsKey($f)) { throw "SHA256SUMS does not list $f" }; if ((Get-FileHash (Join-Path $T $f) -Algorithm SHA256).Hash -ne $S[$f]) { throw "SHA-256 mismatch: $f" }; "${f}: OK" }; $D = Join-Path $VAULT ".obsidian\plugins\gitferry"; New-Item -ItemType Directory -Force $D | Out-Null; foreach ($f in "main.js","manifest.json","styles.css") { Copy-Item (Join-Path $T $f) $D }; "GitFerry $V installed in $D" }
```

Windows support is not yet tested in this pre-release.

**Coming from Vault Sync for Git?** Turn the old plugin off first (GitFerry pauses while it is on, so two plugins never push to the same branch). Then point GitFerry at the same repository, paste a token again and, if the vault is encrypted, type the same passphrase. The repository format is unchanged, so nothing is re-uploaded. Git LFS and hosts other than GitHub are not supported. Afterwards, revoke the old plugin's token on GitHub (Settings → Developer settings, or Applications for its sign-in) and uninstall the old plugin: GitFerry doesn't read or delete another plugin's data.

## Quick start

1. Install and enable the plugin. The **setup wizard** opens.
2. Paste a **classic** token with only the `repo` scope and a short expiration (see the token note above). The wizard also links to a prefilled fine-grained token page; if you use one, check the two settings in the token note.
3. Pick or create a **private** repository.
4. Choose whether this device uploads, downloads or merges, and run the first sync.
5. On your other devices, use **Add another device** (QR code or link), or run the wizard with the same repository.

The first sync never deletes anything: if a file differs, both versions are kept. Details are in [Setup](docs/SETUP.md).

## Documentation

- [Setup](docs/SETUP.md): access tokens, adding devices
- [Features and commands](docs/FEATURES.md): everything the plugin does, and every command
- [Security](docs/SECURITY.md): tokens, encryption limits, data-safety guarantees
- [Limits](docs/LIMITS.md): file sizes and known limits
- [Changelog](CHANGELOG.md) · [Contributing](CONTRIBUTING.md)

## Requirements

- Obsidian 1.11.4 or newer, on desktop (Windows, macOS, Linux) or mobile (iOS, Android).
- A GitHub account.

## Network use, accounts and privacy

This section covers the disclosures Obsidian's developer policies require.

- **Account required.** You need a GitHub account and an access token. The plugin is free; no payment.
- **Network use.** The plugin only connects to GitHub, to read and write your repository:
  - `api.github.com`, always
  - with Sign in with GitHub (once GitFerry's GitHub App is available), also `github.com/login/device/code` and `github.com/login/oauth/access_token`
- **No telemetry, no ads, no third-party services.** Nothing is sent anywhere except GitHub. The author runs no servers.
- **Files.** The plugin lists and reads the files in your vault to sync them, and writes only inside your vault, including the vault's settings folder if you turn on settings sync. It keeps its own state in its plugin folder.
- **Your data stays in your repository.** With end-to-end encryption on, GitHub only stores encrypted content and encrypted file names.

## Credits and license

GitFerry is based on [Vault Sync for Git](https://github.com/x-o-r-r-o/vault-sync-git) 1.8.0 by Fadi. Both are released under the [MIT license](LICENSE), which keeps the original copyright notice. Bundled third-party code (the QR code generator) is listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
