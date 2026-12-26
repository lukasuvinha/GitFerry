# Contributing to GitFerry

**English** · [Português (Brasil)](CONTRIBUTING.pt-BR.md)

Thanks for helping. Bug reports, translations and pull requests are all welcome.

## Documentation language

GitFerry's documentation is written in English, the language of the plugin it is based on, and every page has a Brazilian Portuguese version kept up to date alongside it: `README.pt-BR.md`, `CONTRIBUTING.pt-BR.md` and `docs/pt-BR/`. A change to an English page should update its Portuguese version in the same pull request; if you don't write Portuguese, say so in the pull request and a maintainer will update it. The changelog and release notes are in English with a Portuguese version: every version has its section in `CHANGELOG.md` and the same section in `CHANGELOG.pt-BR.md`, and the release notes carry both (the release workflow refuses to publish without the Portuguese section). The history of Vault Sync for Git stays in English only. Issues and pull requests can be written in English or Portuguese; issues opened by the maintainers carry both. Code, commands, file names and identifiers stay as they are. The plugin interface is translated separately into 8 languages (`src/locales/`, see [docs/TRANSLATING.md](docs/TRANSLATING.md)), and the sync log and *Copy diagnostics* stay in English so that bug reports can be read by anyone.

## Reporting a bug

Open an issue with:

- your Obsidian version and platform (Windows, macOS, Linux, iOS, Android)
- whether end-to-end encryption and settings-folder sync are on
- what you did, what you expected, and what happened
- the sync log (command palette → **Show sync log**). Remove anything private first. The log never contains your token.

Please report security problems privately through GitHub's **Report a vulnerability** button on the repository's Security tab, not in a public issue.

## Development setup

```bash
npm ci
npm run dev      # watch build into main.js
npm test         # unit tests and simulated multi-device sync
npm run lint     # Obsidian's official review rules
npm run build    # type-check and production bundle
```

To try a build, copy `main.js`, `manifest.json` and `styles.css` into `<test vault>/.obsidian/plugins/gitferry/`. Use a throwaway vault and a throwaway repository, never your real ones.

The live suite runs against the real GitHub API in a repository you are happy to have overwritten:

```bash
VSG_LIVE_TOKEN=$(gh auth token) VSG_LIVE_REPO=owner/throwaway-repo npm run test:live
```

The end-to-end suite runs the real Obsidian desktop app (Linux) with the plugin's build, headless, in a Docker container, driven by [wdio-obsidian-service](https://webdriver.io/docs/wdio-obsidian-service). It needs no token: the test connects the plugin, in its throwaway test vault only, to an in-memory GitHub (`FakeGitHub` from `tests/support/fakes.ts`); the plugin's API address stays pinned to github.com and nothing goes to the network except downloading Obsidian. It covers upload, download, a conflict, a 40 MB file, Review of a renamed 40 MB file, Pending, the status panel (button alignment measured at phone, mid and desktop widths, with screenshots in `e2e/results/`; short notices that name the button next to it and never look like links), where the status panel opens (a window by default that never opens by itself at startup; with a side panel chosen, opening it shows the sidebar and focuses the tab, on desktop and in the phone's drawer; the settings choice of window or side panel and of the side; on the phone, the window as a bottom sheet below a simulated status bar; the main buttons side by side when the panel is wide; on the phone, dragging the sheet down from the title or, with the content at the top, from anywhere closes it, a short pull slides it back and a pull on scrolled content only scrolls), *Tools* (sync history as a window over the status panel, never a sidebar tab, on desktop and as a sheet on the phone; *Resolve divergence* replacing the two *Make … match* buttons, where *Cancel* and cancelling the next confirmation delete nothing), *Show QR code* in *Add another device* (hidden until clicked, inside the screen, the one-time code kept apart), and the dialogs' button rows (no button off screen, cut or covered, at 412 px on the emulated phone, at 360 px with the desktop UI in `*.narrow.e2e.ts`, and on a wide window), on the oldest supported Obsidian and the newest, and prints Obsidian's memory and CPU use per test.

```bash
npm run e2e:obsidian                                   # needs Docker
E2E_VERSIONS=latest npm run e2e:obsidian               # newest Obsidian only
E2E_TZ=Asia/Tokyo npm run e2e:obsidian                 # another time zone (default UTC), e.g. to test the pause before 8:00
E2E_LANG=pt_BR.UTF-8 npm run e2e:obsidian              # another system language: Obsidian follows it, so only language-independent tests pass
E2E_MOBILE=0 npm run e2e:obsidian                      # skip the phone-emulated run (Obsidian's mobile UI at 412x915 with touch, *.mobile.e2e.ts)
E2E_PLUGIN_BUILD=path/to/build npm run e2e:obsidian    # test another build (main.js, manifest.json, styles.css)
```

The project is mounted read-only in the container; only `e2e/.obsidian-cache/` (the downloaded Obsidian) and `e2e/results/` (logs, resource samples, summary) are writable. It doesn't run in public CI.

## Project layout

| File | Purpose |
|---|---|
| `src/sync.ts`, `src/plan.ts` | Sync engine and three-way decisions |
| `src/merge.ts`, `src/smartmerge.ts` | Line merge (diff3) and structure-aware merge for JSON, canvas and frontmatter |
| `src/remote.ts`, `src/hosts.ts`, `src/removed-hosts.ts` | Host interface, the GitHub client factory (API pinned to github.com), and the pause for settings that name another host |
| `src/github.ts` | GitHub client on Obsidian's `requestUrl` |
| `src/ghapp.ts`, `src/ghapp-ui.ts` | Sign in with GitHub (device flow) |
| `src/codec.ts`, `src/crypto.ts`, `src/lfs-guard.ts`, `src/ghformat.ts` | Shared-folder mapping, encryption, the guard against Git LFS pointers, and GitHub-friendly Markdown layers |
| `src/conflict-editor.ts` | Keep/keep-both buttons on conflict markers in the editor |
| `src/main.ts`, `src/settings-tab.ts`, `src/wizard.ts`, `src/health.ts`, `src/ui.ts` | Plugin, settings, setup wizard, status panel and dialogs |
| `src/central-model.ts`, `src/next-sync.ts`, `src/sync-runs.ts`, `src/message-help.ts`, `src/sync-plan-text.ts`, `src/panel-ui.ts`, `src/sheet-gesture.ts`, `src/qr.ts`, `src/divergence.ts` | Rules of the status panel, kept free of Obsidian so they can be tested: the current state, the next sync, the run history, explained errors, the copyable sync plan, and the panel's icons and sidebar tab |
| `src/locales/` | Translations |
| `e2e/` | End-to-end tests with the real Obsidian in Docker (wdio-obsidian-service) |

## Rules for changes

- **Desktop and mobile.** The bundle may only `require("obsidian")` and the `@codemirror/*` packages Obsidian provides. No Node or Electron APIs, no native modules, no runtime dependencies. Use `requestUrl`, WebCrypto and the vault adapter.
- **Never lose data.** Edits beat deletions, deleted files go to the trash, and anything ambiguous keeps both versions. Changes to sync decisions (`src/plan.ts`, `src/sync.ts`) need tests.
- **Pass lint and tests.** `npm run lint` must report 0 errors and `npm test` must pass. New features come with tests on three levels: the happy path, bad input, and an attack or abuse case.
- **Lockfile.** Commit `package-lock.json` whenever dependencies change, and check that `npm ci` succeeds.
- **Strings.** Text the user sees goes through `t()` with a key in `src/locales/en.ts`. See [docs/TRANSLATING.md](docs/TRANSLATING.md).
- **Design.** Changes to the interface follow [docs/DESIGN.md](docs/DESIGN.md): Obsidian's look, Material 3's structure. Existing screens don't follow all of it yet.
- Keep the docs up to date for anything users will notice: `CHANGELOG.md`, and the guide it belongs in ([setup](docs/SETUP.md), [features and commands](docs/FEATURES.md), [security](docs/SECURITY.md), [limits](docs/LIMITS.md)). The README stays a short overview: pitch, install, quick start and the network disclosure.

## Translations

Adding a language is one file. See [docs/TRANSLATING.md](docs/TRANSLATING.md).

## Dependencies

[Dependabot](.github/dependabot.yml) opens update pull requests every Monday morning (Brasília time), and the CI runs on each one like on any other pull request. To keep them few and easy to review:
- **npm:** minor and patch updates come grouped, one pull request for production (what goes into `main.js`, today only `qrcode-generator`) and one for development tools. Major updates come one per pull request, because they can break things.
- **GitHub Actions:** all updates in one pull request. Workflows pin each action to a full commit SHA with the version in a comment; Dependabot updates both.
- **At most 3 npm and 2 Actions pull requests open** at a time.
- **Cooldown of 7 days:** a new release waits a week before it becomes a pull request, since releases published by mistake or by an attacker are usually pulled within days. Security fixes don't wait.
- **No automatic major updates for the real-Obsidian test stack** (`@wdio/*`, `wdio-obsidian-*`, `obsidian-launcher`): those tests run only on the maintainer's machine, so the CI would pass without testing them. They are upgraded together, by hand, with `npm run e2e:obsidian`.
- **TypeScript 7 is on hold:** `typescript-eslint`, which the lint uses, accepts only TypeScript below 6.1. Dependabot ignores TypeScript 7 and later until `typescript-eslint` supports it; then remove that entry from `.github/dependabot.yml`. (The project is on TypeScript 6.0, and `tsconfig.json` no longer uses `baseUrl`, which TypeScript 7 removed.)
- **eslint 10 is on hold until after 0.1.1:** its new rules (`no-useless-assignment`, `preserve-caught-error`) flag code that needs review. Dependabot ignores `eslint` and `@eslint/js` 10 and later; to upgrade, remove both entries, raise the two together and fix what the lint reports.
- **CodeMirror follows `obsidian`:** Dependabot ignores `@codemirror/view` and `@codemirror/state`, because `obsidian` requires exact versions of them (see below). Raise them by hand in the same pull request that raises `obsidian`. You don't need to remember: when the versions don't match, `npm ci` fails in the CI and the next step (`scripts/check-codemirror.ts`) says which versions `obsidian` asks for.

Before merging a dependency pull request, read the changes, and for development tools that touch the real-Obsidian tests run `npm run e2e:obsidian`.

The `obsidian` package (type definitions only) pins `@codemirror/view` and `@codemirror/state` to exact versions. If a grouped pull request raises them past what `obsidian` asks for, `npm ci` fails with `ERESOLVE`: keep them at the versions in the `peerDependencies` of `obsidian` (`npm view obsidian@<version> peerDependencies`).

## Releases

Maintainers release by following [docs/RELEASING.md](docs/RELEASING.md).

By contributing, you agree that your contributions are licensed under the MIT License.
