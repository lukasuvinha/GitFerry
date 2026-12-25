# Releasing and listing in the Obsidian Community directory

**English** · [Português (Brasil)](pt-BR/RELEASING.md)

Since May 2026, plugins are listed through the **Obsidian Community directory** (community.obsidian.md), which reviews them automatically. The old pull request to `obsidianmd/obsidian-releases` is no longer used.

## Language

Release notes are written in English with a Portuguese version: the version's section in `CHANGELOG.md` and the same section in `CHANGELOG.pt-BR.md`. `scripts/release-notes.ts` joins them into the release description (English, a rule, then "Português") and fails if either is missing. The documentation is in English with a Portuguese version kept alongside; see [CONTRIBUTING.md](../CONTRIBUTING.md#documentation-language).

## Every release

1. Bump `version` in `manifest.json` and `package.json`. Add `"<version>": "<minAppVersion>"` to `versions.json` and a `## <version>` section to `CHANGELOG.md` and to `CHANGELOG.pt-BR.md` (same heading, Portuguese text).
2. Run `npm run build && npm run lint && npm test` (lint must show 0 errors).
3. Commit, push, then tag **exactly the version, with no `v`**:

   ```bash
   git tag 1.0.1
   git push origin 1.0.1
   ```

   **Betas** carry a suffix in the version (`0.1.1-beta.1`, `1.0.0-rc.1`), the same in `manifest.json`, `versions.json` and the tag. The workflow publishes any version with a `-` as a **pre-release** from the start, so it is never shown as *Latest*. A version without a suffix (`0.1.1`) is published as a normal release, so a beta always needs the suffix.

   **Beta numbering.** While a beta has not become a normal release and the work is still on the same changes, **only the beta number goes up**: `0.1.1-beta.1`, `0.1.1-beta.2`, `0.1.1-beta.3`... until the final `0.1.1`. The numbers before the suffix change only when a normal release ships (then the next betas are `0.1.2-beta.1`, `0.1.2-beta.2`...); the minor number (`0.2.0`) is not used for the next beta. **If it is not clear which number to use, ask the maintainer before publishing.** Published tags and releases are never renamed.

   **When a beta moves on and when the final ships** (maintainer's rule, December 2026). Betas stay pre-releases. The next beta can ship once the current one is approved on **at least one** device; a device left untested in one beta is tested in a later one. A version without a suffix (for users just `0.1.1`) ships only after it has been **tested and approved on every target device**: Android, Linux (Linux Mint 22.3) and Windows (including the PowerShell install line).

   **Before the final 0.1.1: fine-grained token check** (maintainer's decision, December 25, 2026). In 0.1.1-beta.12 a fine-grained token with the private vault repository selected again listed only public repositories, while a classic token worked. GitFerry lists repositories with `GET /user/repos` and shows everything GitHub returns. Before the final, run this in a terminal (the token is not shown and is cleared at the end; replace `OWNER/REPO`):

   ```bash
   read -rsp "Fine-grained token: " T; echo
   curl -s -o /dev/null -w "Direct access: HTTP %{http_code}\n" -H "Authorization: Bearer $T" https://api.github.com/repos/OWNER/REPO
   curl -s -H "Authorization: Bearer $T" "https://api.github.com/user/repos?per_page=100&affiliation=owner,collaborator,organization_member" | python3 -c 'import sys,json; d=json.load(sys.stdin); print("private in list:", [r["full_name"] for r in d if r["private"]] if isinstance(d,list) else d)'
   unset T
   ```

   - **HTTP 404 and no private repository in the list:** GitHub itself doesn't give the token that repository, so it is the token's setup (*Repository access*, *Resource owner*, or an old token pasted). Fix the token and confirm the plugin lists the repository; the final can ship.
   - **HTTP 200 and the repository in the list, but missing in the plugin:** it is a GitFerry bug. If it can be fixed (test that reproduces it first), fix it before the final; otherwise open an issue with this diagnosis and leave it for the next version, keeping the classic-token advice in the docs.

   **Review the documentation at the end of every stage** (maintainer's rule, December 2026). When a stage ends, a beta included, all the documentation (English and Portuguese) is reviewed and corrected before the next stage starts.

   Why the betas are `0.1.1-beta.N` and not `0.1.0-beta.N`: `0.1.0` was published without a suffix, and semantic versioning puts a suffixed version *before* the same version without one (`0.1.0-beta.2` < `0.1.0`), so BRAT would see it as older and not offer it. A beta must always sort after the last release.

4. The **Release** workflow checks the tag against the manifest, then builds, lints and tests. On a public repository it also attests build provenance. It then publishes a GitHub release with `main.js`, `manifest.json`, `styles.css` and `SHA256SUMS`, using both changelog sections as notes. It stops before building if the Portuguese section is missing.

The directory re-scans every new release. If a release fails review, it is hidden from search until a fixed version ships.

## First listing (done once, by the author)

1. Make the repository **public**. The directory doesn't accept closed-source or private plugins.
2. Re-run the latest release (delete and re-push the tag) so it carries a provenance attestation for the "verified" badge.
3. Go to community.obsidian.md, sign in with your Obsidian account, and connect GitHub.
4. Choose **Plugins → New plugin**, enter `https://github.com/lukasuvinha/GitFerry`, pick the owner, accept the developer policies, and submit.
5. Review results appear on the dashboard within minutes. Listed plugins show up in Obsidian within about 24 hours.

## Checklist the plugin already meets

- **Manifest:** id has no "obsidian" and doesn't end in "plugin"; the name is Basic Latin; the description starts with a verb, ends with a period, and is under 250 characters; `isDesktopOnly: false` (no Node or Electron APIs); minAppVersion 1.11.4 matches the APIs used.
- **Files:** LICENSE (MIT). README discloses that an account is needed, the network use (only GitHub), and that there is no telemetry, no ads and no access outside the vault.
- **Code:**
  - `eslint-plugin-obsidianmd` 0.6: 0 errors, and 10 warnings: the deprecated `setWarning()`, which Obsidian versions before 1.13 still require; `.instanceOf()`, deprecated in Obsidian 1.16 but needed below it (minAppVersion is 1.11.4); and 8 suggestions to use `activeDocument` or `.instanceOf()` for popout windows, none of them a defect in the main window, left for after 0.1.1. Its `no-unsupported-api` rule checks the APIs used against minAppVersion.
  - No innerHTML, no inline styles, no browser storage, no default hotkeys; command names don't include the plugin name.
  - Uses `requestUrl`, `fileManager.trashFile`, `normalizePath` and `configDir`.
