# Setup

**English** · [Português (Brasil)](pt-BR/SETUP.md)

[README](../README.md) · [Setup](SETUP.md) · [Features](FEATURES.md) · [Security](SECURITY.md) · [Limits](LIMITS.md)

The quickest way is the **setup wizard**. It opens on first launch, or run **Run setup wizard** from the command palette or settings. It connects your GitHub account, lets you pick or create a private repository, asks whether this device should upload, download or merge, and runs the first sync with progress. It warns when another sync tool (Obsidian Sync, iCloud, Obsidian Git, Vault Sync for Git…) is active on the same vault, since two sync tools on one vault fight over the files.

## With an access token (recommended for now)

1. Create a **private** repository on GitHub, or use **Create private repository** in the settings.
2. Create a token. **For now, use a classic token:** in our Android tests a fine-grained token did not sync, and a classic token worked well.
   - **Classic token** ([create one](https://github.com/settings/tokens/new)): only the **`repo`** scope and a **short expiration** (for example 30 days). It reaches all your repositories, so revoke it on GitHub when you stop testing.
   - **Fine-grained token** ([create one](https://github.com/settings/personal-access-tokens/new); the wizard and settings link to a prefilled page): *Only select repositories* → your vault repository, **Contents: Read and write**. Add **Administration: Read and write** only if you want the plugin to create the repository; you can remove it afterwards. A token that can read but not write shows a notice that names the missing permission.
3. In Obsidian, open Settings → GitFerry, paste the token, set owner and repository (or select **Choose** next to *Repository* to pick from your repositories), then select **Test connection**.
4. Run **Sync now** (ribbon icon, status bar or command palette).

Repeat on each device with the same repository. An existing vault on a second device is safe: the first sync never deletes anything, and any file that differs is kept in both versions.

The token is only ever sent to `api.github.com`. It is stored on the device, in Obsidian's secure storage, never in `data.json`, so it is never uploaded, even with settings-folder sync on.

## Sign in with GitHub (coming)

GitFerry will have its own GitHub App (only *Contents: read and write* on the repositories you pick, plus the mandatory *Metadata: read*). Until it is registered, the **Sign in** button stays hidden and access tokens are the way to connect. With the App, creating a repository from the plugin won't be possible (that needs the *Administration* permission, left out on purpose): create it on github.com first.

## Add another device with a link or QR code

On a device that already syncs, choose **Add another device** (status panel, settings, or the command palette). It makes a link with the repository, branch and your sync choices; **Show QR code**, next to *Copy link*, draws it as a QR code (on phones and desktop, made on the device, nothing sent to another service). Install the plugin on the new device, then scan the code with its camera or open the link there. The new device shows exactly what the link will change and asks before applying it.

- Optionally include the token. It is encrypted with a one-time code that is shown on screen, apart from the QR code, and never included in the link or the QR code; type it on the new device.
- Links that point to another host or API server are refused.
- Only open setup links you created yourself.

## Coming from Vault Sync for Git

Turn the old plugin off on every device first: GitFerry pauses while it is on. Then set GitFerry up with the same repository and paste a token. If the vault is end-to-end encrypted, type the same passphrase: the repository format is the same, so nothing is re-uploaded. Settings, tokens and keys from the old plugin are not carried over. Repositories that use Git LFS are not supported: GitFerry stops with a message instead of writing LFS pointer files into the vault. When everything works, revoke the old plugin's token on GitHub and uninstall the old plugin: GitFerry doesn't read or delete another plugin's data.

On each device, GitFerry asks you to **confirm the sync destination** the first time (and again if its settings file changes it from outside). Plugins turned on through the repository also wait for your confirmation on each device; see [Security](SECURITY.md).

## Requirements

- Obsidian 1.11.4 or newer, on desktop (Windows, macOS, Linux) or mobile (iOS, Android).
- A GitHub account and an access token.
