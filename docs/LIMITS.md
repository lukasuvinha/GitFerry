# Limits

**English** · [Português (Brasil)](pt-BR/LIMITS.md)

[README](../README.md) · [Setup](SETUP.md) · [Features](FEATURES.md) · [Security](SECURITY.md) · [Limits](LIMITS.md)

## GitHub only

- GitFerry talks to `api.github.com` only. GitHub Enterprise, GitLab, Gitea / Forgejo / Codeberg and Bitbucket are not supported. A vault set up for another host (for example settings copied from Vault Sync for Git) pauses sync with a notice until you choose a GitHub repository; nothing is uploaded elsewhere and no files change.
- Git LFS is not supported. A repository that contains LFS pointer files stops the sync with a message naming the file, instead of writing the pointer text into the vault. Exclude the file or remove it from LFS.
- Every sync is one atomic commit with fast-forward-only updates. Snapshots are tags.

## Limits

- The maximum file size defaults to 50 MB and can go up to 100 MB (GitHub's own limit).
- **Big files on phones** (issues #1 and #2 of the original plugin). Preparing a big file uses several times its size in memory (reading, encryption, fingerprint, sending), and a phone's system can close Obsidian without warning. Since 0.1.1-beta.6, phones skip files over 20 MB in both directions by default (adjustable in *This device only*) and big files are sent one at a time. Sync of a file over the limit is suspended on that phone, including renames and deletions made there; to delete such a file everywhere, delete it on a computer. A file you downloaded on demand is exempt, by your choice, and still costs that memory. Downloads still run 4 at a time. A full reduction of memory use is planned ([issue #11](https://github.com/lukasuvinha/GitFerry/issues/11)).
- **Repositories in Git's SHA-256 object format are not supported yet** (issue #7 of the original plugin): GitFerry checks files with SHA-1 ids. Such a repository is refused with a clear message before anything is sent or deleted. In an empty SHA-256 repository, the first step still creates the `.gitattributes` file before the refusal. Use a regular repository (SHA-1, GitHub's default). Full support is planned ([issue #12](https://github.com/lukasuvinha/GitFerry/issues/12)).
- Plugin code doesn't sync: install plugins from the community store on each device. Plugin settings (`data.json`) need end-to-end encryption to sync.
- A file or folder whose name looks like a Windows 8.3 short name (up to 8 characters ending in `~` and a number, with an extension of up to 3: `Plan~1.md`, `DRAFT~2`) doesn't sync on any device. It is left alone, never deleted; rename it to sync it. Longer names with a tilde (`Plan~1 final.md`, `Notes~2024.md`) sync normally.
- Files Obsidian doesn't index (the settings folder, hidden files, `.gitignore`) are checked every few minutes (at most every 5 minutes, and on every full scan), rather than right after each change. Hidden files inside normal folders are only synced with *Hidden files inside folders* on.
- A file or folder renamed only by letter case on another device (`Note.md` → `note.md`, `Notes/` → `notes/`) is renamed here in the same sync, also on case-insensitive disks (macOS, Windows, iOS). If this device has files in that folder that the other device didn't have, the files that moved are renamed one by one, and on a case-insensitive disk the folder keeps its old spelling here.
- GitHub-friendly Markdown (shared folders) doesn't rewrite links relative to the note's folder, and doesn't convert callouts nested inside other quotes.
- Shared folders are not end-to-end encrypted. A redesigned, opt-in secure sharing is planned.
- Empty folders aren't kept while end-to-end encryption is on, or with the vault in a folder of the repository.
- Closing a desktop window starts a last upload of pending edits, but a closing window can't wait for network requests, so a large or slow upload may not finish; the edits then simply sync next time. Use **Sync and close Obsidian** to be sure.
- With the vault in a folder of the repository, the vault's end-to-end encryption marker lives in its folder (`<folder>/.vault-sync/encryption.json`), and so does its device list (`<folder>/.vault-sync/devices.json`).
- **The device list only sees the latest 50 commits** of the branch. A device whose last sync is older than that disappears from the panel, hidden or not. Device names are not authenticated: anyone who can write to the repository can make commits under any device name.
- `sync: false` is read from Obsidian's metadata cache; a note Obsidian hasn't indexed yet waits for the next sync instead of being uploaded.
- On Windows, a note renamed elsewhere to a name Windows can't store (such as `a:b.md`) is kept under its old name here, and the status panel lists the name to fix.
- **What has been tested on real devices.** GitFerry is tested on Android: in the first beta tests a fine-grained token did not sync and a classic token worked (see [Setup](SETUP.md)), and on 0.1.1-beta.3 (December 22, 2026) the status panel worked and showed everything it should. 0.1.1-beta.4 was approved on Android and on Linux desktop (Linux Mint 22.3). **Not tested yet:** Windows (including the PowerShell install line), macOS and iOS, the device list of 0.1.1-beta.5, and the 0.1.1-beta.6 changes (20 MB phone limit, aligned status panel, device ⋮ menu) on a real device; the panel was checked in the real Obsidian in Docker, in the default light theme only (dark and community themes not checked). The original plugin was tested on Android (Obsidian 1.14.4, Android 13).
- **The status panel is hard to find on phones** (seen on Android, 0.1.1-beta.3): its ribbon icon can be hidden in the mobile sidebar, and the sync icon looks like Obsidian Sync's. 0.1.1-beta.4 keeps the panel as a tab in the left sidebar on phones, adds an **Open status** button to the settings, gives the command an icon and uses Git-shaped icons (approved on Android in 0.1.1-beta.4). On older versions, use the command palette: *Open sync status panel*.
- **Time limit for GitHub requests.** Every request has a time limit (30 s for reads, longer for big files, growing with their size). On a very slow connection a big upload can hit it; the sync then stops with "GitHub did not respond within N s", nothing is lost, and the next sync tries again. The limits will be tuned after more tests on real phones.
