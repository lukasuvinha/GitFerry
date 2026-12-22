# Security

**English** · [Português (Brasil)](pt-BR/SECURITY.md)

[README](../README.md) · [Setup](SETUP.md) · [Features](FEATURES.md) · [Security](SECURITY.md) · [Limits](LIMITS.md)

For network use, accounts and privacy, see the [README](../README.md#network-use-accounts-and-privacy).

- The token and device name are stored per device and never synced. GitFerry only talks to `api.github.com`: the API address is fixed in the code, so a changed `data.json`, a setup link or a value left by an older version can't send the token anywhere else. Setup links that name another host or API server are refused.
- Use a token limited to the vault repository. If it leaks, the damage is limited to that one repository.
- **Sign in with GitHub** will use GitFerry's own GitHub App, with only *Contents: read and write* on the repositories you choose (plus the mandatory *Metadata: read*). Its access token lasts 8 hours and is renewed on the device; no client secret exists in the plugin, and the author never sees your tokens or data. Until the app is registered, sign-in is hidden. The original plugin's app is not used.
- For pasted GitHub tokens, the status panel warns two weeks before the token expires, and a notice appears in the last week.
- **Plugin code never syncs.** Inside `.obsidian/plugins/`, only each plugin's `data.json` can sync, and only with end-to-end encryption on (some plugins' settings run code or commands, such as Templater scripts or Shell commands). Anything else in a plugin folder, in any spelling (`MAIN.JS`, `Plugins/`, workers, `.wasm`), is never uploaded or written, whatever your settings or exclude patterns say. GitFerry's own folder, including its settings file, never syncs. Plugin code already in a repository is left there, not deleted.
- **Windows short names never sync.** A path with a part shaped like a Windows 8.3 short name (`PLUGIN~1`, `OBSIDI~1`, `GIT~1`, `COMMUN~1.JSO`) is never uploaded or written, anywhere in the vault: on Windows such a name can be another way into `.obsidian`, its plugin folders or a `.git` folder, which would get around the rules above.
- **Plugins turned on through the repository** (`community-plugins.json`) stay off on each device until you confirm them there; turning a plugin off elsewhere applies here. The list of plugins waiting is kept with the sync state, so clearing Obsidian's local storage can't make this device turn them off on the others. Install plugins from the community store.
- **The sync destination is confirmed on each device.** The repository, branch and repository folder you choose are stamped in device storage. If the plugin's settings file changes them from outside (another plugin, a copied file), sync pauses until you confirm the new destination. Shared folders work the same way and need *Turn on sharing on this device*, which is off by default.
- Remote paths are validated (no `..`, no absolute paths, no empty segments) before anything is written.
- **Setup links** contain the host, repository, branch and sync choices, and no secrets unless you include the token, which is encrypted with a one-time code (AES-GCM, key from PBKDF2-SHA256) that is never part of the link. Opening a link only shows what it would change; nothing is applied until you confirm. Only open links you created yourself.
- **End-to-end encryption limits.**
  - Encrypted files still reveal approximate file sizes and path lengths, and whether two files are identical. Commit messages show the device name, the time and how many files changed.
  - Commits made before version 1.6.2 list the changed file names in their messages, and those messages stay in the repository's history.
  - Each file's content is bound to its path (since 1.8.0): a file moved to another name or swapped with another file in the repository no longer decrypts, so the sync reports it instead of showing the wrong text. Someone with write access can still put back an *older* version of a file under the same name, or delete files; they can't read or forge content. Repositories encrypted before 1.8.0 keep the older format, where content isn't bound to its path, until you choose *Upgrade encryption*.
  - Shared folders are never encrypted, because collaborators must read them.
- **Deleting files.** Deletions that arrive from another device follow Obsidian's *Deleted files* setting (system trash, `.trash` folder, or permanent); they also stay in the repository's history. Local content that was never uploaded and gets replaced (for example "the repository wins", or *Make this device match the repository*) always goes to the system trash or `.trash`, even with permanent deletion on.
- **Data-safety guarantees.**
  - A file you are editing while a sync runs is never overwritten; it waits for the next sync.
  - A missing or renamed branch never reads as "everything was deleted", and a force-pushed (rewritten) history never makes files look deleted.
  - A deleted note and a new note made from the same template are not mistaken for a rename.
  - Sync state copied in from another device (for example by iCloud) is ignored.
  - **An interrupted sync can't turn your next edit into a conflict copy.** Before moving the branch, the device records the commit it is publishing. If GitHub applied the sync but the answer was lost (network drop, app closed at that moment, or the time limit), the next sync recognizes that commit as its own instead of treating it as someone else's change.
  - **A sync can't hang forever.** Every GitHub request has a time limit; when it runs out the sync stops with a message, nothing is lost, and the next sync tries again. Restore, *Upgrade encryption* and *Remove unencrypted files* check the branch first when an answer was lost, so they don't report an error for a change GitHub did apply.
  - A sync state file edited outside the plugin can't make it call other GitHub API addresses with your token: saved commit and file ids are checked, and a state that fails the check starts from a fresh baseline (nothing is deleted).
- **Sync log and history stay on the device.** The log (last 200 lines) and the run history (last 20 syncs) are kept in the plugin's folder, which never syncs, with tokens removed. They contain file names, also when end-to-end encryption is on. *Copy diagnostics* and *Copy the next sync plan* go to the clipboard only; with encryption the plan has counts only, no names. *Clear log and history* asks before clearing.
