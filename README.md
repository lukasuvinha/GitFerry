# GitFerry

**Sync and back up your Obsidian vault with a private GitHub repository.** It works the same on desktop and mobile (Windows, macOS, Linux, iOS, Android), and you don't need to install Git.

Your vault lives in a GitHub repository you own. Every device syncs through that repository, which also keeps a full history of every change. GitFerry focuses on one host, GitHub, so that every feature can be tested end to end, and treats security and data safety as the main features.

> **Status: 0.1.0, in validation.** GitFerry is a continuation of [Vault Sync for Git](https://github.com/x-o-r-r-o/vault-sync-git) by Fadi (MIT), reduced to GitHub only and being hardened. Expect changes before 1.0.

## Highlights

- **No Git install.** No `git` binary and no `.git` folder: the plugin talks to the GitHub API, so it works the same on every device.
- **Atomic syncs.** Every sync is one commit, and the branch only moves forward (fast-forward), so two devices never overwrite each other's push.
- **Real merging.** Edits from two devices are merged line by line; canvases and frontmatter merge by structure. When the same lines change, both versions are kept, or you pick change by change.
- **Safe by default.** Edits win over deletions, deleted files go to the trash, a delete guard stops mass deletions, a note you're editing is never overwritten, and you're warned when another sync tool runs on the same vault.
- **Backups and history.** Restore a file, a folder or the whole vault to any earlier point, recover deleted files, and follow a note's history back through renames.
- **See before you sync.** Changed lines are marked in the editor, with one-click revert and *who last changed this line*. Review pending changes with diffs, and check everything in a status panel.
- **Private by design.** Optional end-to-end encryption: GitHub only stores unreadable data, including file names. Your token is bound to `api.github.com` and never sent anywhere else.
- **Fits every device.** Sync only some folders on a phone, keep big attachments in the repository until you need them, add a new device with a QR code, and use it in 8 languages.

## Install

GitFerry is not in the community plugin list yet.

- **Manual:** download `main.js`, `manifest.json` and `styles.css` from the latest [release](https://github.com/lukasuvinha/GitFerry/releases/latest) into `<vault>/.obsidian/plugins/gitferry/`, then enable the plugin under Settings → Community plugins.
- **BRAT:** in the BRAT plugin, add `lukasuvinha/GitFerry` to get new releases on each device.

**Coming from Vault Sync for Git?** Turn the old plugin off first (GitFerry pauses while it is on, so two plugins never push to the same branch). Then point GitFerry at the same repository, paste a token again and, if the vault is encrypted, type the same passphrase. The repository format is unchanged, so nothing is re-uploaded. Git LFS and hosts other than GitHub are not supported.

## Quick start

1. Install and enable the plugin. The **setup wizard** opens.
2. Paste a fine-grained access token limited to your vault repository (the wizard links to a prefilled GitHub page).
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
  - with *Install plugin code from official releases* on: `raw.githubusercontent.com` (Obsidian's community plugin list, read only when a plugin turned on elsewhere is missing or outdated here) and `github.com` (the plugin's release files, only after you confirm an install, served from `*.githubusercontent.com`)
  - with Sign in with GitHub (once GitFerry's GitHub App is available), also `github.com/login/device/code` and `github.com/login/oauth/access_token`
- **No telemetry, no ads, no third-party services.** Nothing is sent anywhere except GitHub. The author runs no servers.
- **Files.** The plugin lists and reads the files in your vault to sync them, and writes only inside your vault, including the vault's settings folder if you turn on settings sync. It keeps its own state in its plugin folder.
- **Your data stays in your repository.** With end-to-end encryption on, GitHub only stores encrypted content and encrypted file names.

## Credits and license

GitFerry is based on [Vault Sync for Git](https://github.com/x-o-r-r-o/vault-sync-git) 1.8.0 by Fadi. Both are released under the [MIT license](LICENSE), which keeps the original copyright notice. Bundled third-party code (the QR code generator) is listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
