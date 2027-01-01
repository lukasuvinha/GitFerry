# Changelog

**English** · [Português (Brasil)](CHANGELOG.pt-BR.md)

## Unreleased

**Security** (from an external audit; every fix has a test that reproduces the problem)
- **Nothing is sent to a repository you haven't confirmed.** When the settings file changed the repository from outside, sync paused, but history, compare, recently deleted files, snapshots and *Upgrade encryption* still used the new address, and the last two could write to it. The check is now in the GitHub client, so every command obeys it.
- **Shared folders that are off or not confirmed on a device are left alone, and you are told they have no backup.** History, compare, *Use the repository version*, *Open on GitHub* and change markers no longer contact their repository. The status panel, the settings and a one-time notice say that the folder isn't backed up from that device. It is never sent to the main repository by itself.
- **The plugin list can't be replaced through another spelling.** `COMMUNITY-PLUGINS.JSON` in the repository could turn on an installed plugin without asking, or make the list disappear. Other spellings never sync, and a list deleted or renamed in the repository stays on the device.
- **Exclude patterns can't freeze the app.** A short pattern with many wildcards, for example in a `.gitignore` that came from the repository, could lock Obsidian. Matching now takes one pass over each path. More than 128 KB of `.gitignore` rules stops the sync with a message.
- **The older encryption format is refused in an upgraded repository.** Someone with write access could put one note's old file in place of another. Older versions still open from the history, and restoring them stores the current format.
- **The encryption marker is checked before use:** 600,000 to 5,000,000 iterations, a valid salt and check value, at most 4 KB.
- **The phone's size limit for sending also applies inside shared folders.**
- Every id that becomes part of a GitHub address is checked first.
- **A note with `sync: false` is no longer uploaded when you sync right after writing it.** The plugin asked Obsidian's index, which lags a moment behind, and kept the answer for 2 seconds. A note that had just gained `sync: false`, or was created with it, could be sent. The plugin now reads the note itself, also right before the upload and in open tabs not saved yet. If a note was sent this way before, it stays in the repository's history: check your private notes there.
- **A missing encryption marker no longer means "not encrypted".** The file that says a vault is encrypted is in the repository, and anyone who can write there can delete it. A device without the key (new, or with the key removed) then sent the notes unencrypted. It now stops when the repository still has encrypted names, or when this device remembers that it was encrypted, and explains how to recover. A device with another vault's key no longer writes its own marker over that repository. If you stopped using encryption on purpose, the encryption dialog lets you say so.

**Fixes**
- *Make this device match the repository* moves a local file to the trash only after the repository's version was downloaded and opened.
- **A device no longer shows up under another device's name.** One tap on *Join with…* on the phone could join two different devices, and the computer then called itself by the phone's name. The device you are using now always shows its own name, *Join with…* asks first and warns when both devices are in use, and a wrong join already saved is not followed: the status panel shows the devices apart, with a *Separate* button.
- **An edit made at the same moment is no longer overwritten.** *Resolve* on a conflict copy, *Use the repository version* and restoring a version from the history could write over a note that had just changed. They now check it right before writing, including text typed and not saved yet; if it changed, nothing is replaced and you see "The note changed, try again."
- ***Resolve* on a conflict copy keeps the version that was in the note in the trash.** Before, it was only replaced.
- **Restoring a version over the current file doesn't run during a sync,** like *Use the repository version*. *Restore as copy* still works during a sync.
- **A sync that couldn't send no longer undoes what another device did next.** When another device pushed in the middle of a sync, or the connection dropped after the downloads, the next try took what had just arrived for an edit made here. It could send back a version the other device had undone, bring back a deleted note, delete a restored one, or make a false conflict copy. The same happened with renames, merged edits and empty folders. This device now remembers each version as soon as it is applied, also if you close Obsidian after the failure.
- ***Make this device match the repository* no longer loses a note renamed only by letter case.** On disks that ignore case (Windows, macOS, phones), renaming `n.md` to `N.md` and then using it removed the note, and the next sync deleted it on GitHub. It now counts as one replaced note: yours goes to the trash and the repository's version stays.
- **Files are checked again right before they are removed or replaced.** *Free up space* and *Delete copy* could remove a file you edited while the question was open, and a conflict that keeps both versions could overwrite a note saved at that moment. A file that changed now stays, and you are told. *Free up space* always uses the trash, as its window says, even when Obsidian is set to delete permanently.
- **A note deleted on another device no longer comes back when the system trash doesn't work.** In Obsidian 1.16, a file that can't go to the system trash stays where it is. GitFerry took it as deleted, and the next sync sent it to GitHub again. It now goes to the vault's `.trash` folder. If that fails too, the sync shows an error and tries again next time. Obsidian may still show its own notice that the system trash failed.
- **Creating a snapshot during a sync no longer makes either of them fail.** Both save this device's sync state, and they used the same temporary file. The sync or the snapshot could stop with an error, and the state file could disappear until the next save. If Obsidian closed before that, the device compared everything from scratch. The state is now saved one at a time, and reading it waits for a save in progress.

**Status panel**
- **It looks like the rest of Obsidian.** Buttons and history filters use Obsidian's own shape and size, so they follow your theme. In the different-versions warning, the version is plain text instead of a colored tag.
- **Each device has an icon:** phone, tablet, laptop or computer, read from its name. A name that doesn't say gets a neutral icon.
- **Easier to tap on phones and tablets.** Every button in the status panel, the device list and the custom pause window is at least 48 px tall (it was 40).
- **Buttons stay put while the panel loads.** Gray bars hold the place of the device list until GitHub answers, at the size it had last time on that device. The first time, or when a device was added, the list can still change size. If the list can't be loaded, the panel says so there; before, the list just disappeared.
- **Device names are never cut.** They wrap onto as many lines as needed, in the list and in the different-versions warning. The device name field stops at 64 characters, the most the list keeps.
- **Your system's *reduce motion* setting is respected:** the sync icon doesn't spin, and the phone sheet and the pause wheels move without sliding. The sheet still follows your finger.

## 0.1.1-beta.13 (2026-12-25)

> **Beta (pre-release).** Keep a backup of your vault and try it on a test vault first.

> **Token: use a classic token for now.** In our Android tests a **fine-grained** token did not sync, and in 0.1.1-beta.12 a fine-grained token with the private vault repository selected listed only public repositories, while a **classic** token worked well. This is a known problem, to be checked before the final 0.1.1 (see Limits). With a classic token, use only the `repo` scope and a short expiration, and revoke it when you stop testing.

> **Updating from 0.1.1-beta.5 or earlier on a phone:** the phone's default limit is 20 MB per file since 0.1.1-beta.6 (it was 25 MB for downloads). A file of 20 to 25 MB that the phone already downloaded is suspended there: nothing is lost, and raising the phone's limit to 25 keeps syncing it.

**Status panel**
- **Main buttons side by side in the wide window.** In the status window on a computer, *Pause* and *Review* sat at the left under *Sync now*, with an empty space on the right. When the panel is wide (the window on a computer, or a widened sidebar), *Sync now*, *Pause* and *Review* now share one line at the same width. On a phone, in a narrow window and in the side panel they stay as before: *Sync now* across the full width and the others below it.
- **The status window on a phone stays below the status bar.** On Android, the title and the close button sat under the phone's status bar, with an unused space at the bottom. On a phone the window is now a sheet attached to the bottom of the screen: as tall as its content, never taller than the space below the status bar, and it scrolls inside when longer.
- **Simpler choice of where the status panel opens.** Settings → *This device only* → *Where the status panel opens* now has two options, *Window over the notes (default)* and *Side panel*. Only with *Side panel* a second choice, *Panel side*, appears: *Right sidebar* or *Left sidebar* on a computer, *Left drawer* or *Right drawer* on a phone (Obsidian's drawers that open by swiping from the edge). A side chosen before is kept. The explanation is one short line.
- **Side choice on Android.** In 0.1.1-beta.12 on Android, picking the left side seemed to leave the panel on the right. It could not be reproduced in Obsidian's phone emulation, where both sides work through the settings screen (now covered by tests). The sync log now records each change of place (what was asked, what was stored and where the tab went), so *Copy diagnostics* shows it if it happens again.
- **Drag the status window down to close it on a phone.** Dragging from the title now follows your finger and closes past a quarter of the window (or with a quick flick); released earlier, it slides back. When the content is scrolled to the top, pulling down from anywhere in the window closes it too; otherwise the pull only scrolls. A small handle at the top shows it can be dragged. Before, only Obsidian's own gesture on the title worked, it asked for half the window, and the title sat under the status bar, so the pull often opened Android's notification shade.

**Tools**
- **Sync history opens as a window.** *Tools → Sync history* (and the command and ribbon icon) opened a tab in the right sidebar; on a phone it landed hidden in a drawer behind the status window and seemed to do nothing. It now opens over your notes like the status window, a sheet from the bottom on phones that closes by dragging it down. A history tab kept in an older saved layout still works.
- **One "Resolve divergence" button instead of the two "Make … match" buttons.** It compares this device with the repository without changing anything and lists what is only here, only in the repository, and different on both. You pick the side that wins; the next screen still lists every file and asks for confirmation, and *Cancel* at any step changes nothing. A device that only downloads can't pick itself. The two old commands stay in the command palette.

**Add another device**
- **Show QR code button.** The QR code came from Vault Sync for Git, which never showed it on phones, though the text mentioned scanning. Next to *Copy link* there is now a **Show QR code** button with a small QR icon, on phones and desktop. The code is drawn on the device. With the token included, the QR code holds only the link with the encrypted token; the one-time code stays on screen, apart from it.

**Testing on a phone** (Android phone such as a Galaxy S25, on a test vault)
1. Open the status window. Its title and **X** sit below the phone's status bar, and there is no empty band at the bottom.
2. Drag the window down by its title: it follows your finger and closes, and Android's notification shade does not open. Drag only a little and let go: it slides back.
3. Open it again, with the content at the top. Pull down from the middle of the window: it closes. Scroll down a bit first and pull down again: now it only scrolls.
4. **Tools → Sync history** opens over the status window, as a sheet you can drag down to close; you are back on the status window.
5. **Tools → Resolve divergence** on a test vault with a file only on the phone: the window lists it under *Only on this device*. Tap **Cancel**: nothing changes. Open it again, pick **GitHub wins** and cancel the next screen: the file is still there.
6. **Tools → Add another device → Show QR code**: a QR code appears; tap **Hide QR code** to hide it. Scan it from another device's camera if you can.
7. **Side panel on the left:** in Settings → *This device only* → *Where the status panel opens*, choose **Side panel**, then **Left drawer** in *Panel side*, and open the status. If the panel shows up in the **right** drawer instead, run **Copy diagnostics (for a bug report)** from the command palette right away and send the text: the log now records what was asked, what was stored and where the tab went.

**Testing on a computer**
1. Open the status window: *Sync now*, *Pause* and *Review* share one line.
2. **Tools → Sync history** opens as a window, not a sidebar tab; **Esc** closes it.
3. **Tools → Add another device → Show QR code** shows the QR code under the link.

## 0.1.1-beta.12 (2026-12-25)

> **Beta (pre-release).** Keep a backup of your vault and try it on a test vault first.

> **Token.** In our Android tests a **fine-grained** token did not sync, and a **classic** token worked well. With a fine-grained token, check **Repository access** (your vault repository selected) and **Contents: Read and write**. With a classic token, use only the `repo` scope and a short expiration, and revoke it when you stop testing.

> **Updating from 0.1.1-beta.5 or earlier on a phone:** the phone's default limit is 20 MB per file since 0.1.1-beta.6 (it was 25 MB for downloads). A file of 20 to 25 MB that the phone already downloaded is suspended there: nothing is lost, and raising the phone's limit to 25 keeps syncing it.

**Status panel**
- **The status panel opens as a window.** Opening the status (ribbon icon, command, status bar, settings button) now shows a window over your notes, on phones and desktop, like the *Large deletion detected* one; it closes back to your notes, and it no longer opens by itself when Obsidian starts. When an action in it opens a note, the window closes so the note is visible.
- **Side panel as an option.** To keep the previous panel as a tab in a sidebar, choose *Side panel on the right* (or *on the left*) in Settings → *This device only* → *Where the status panel opens*. A side you chose before is kept; *Only when opened* becomes the window.
- **Opening the status shows the side panel.** With a side panel chosen, opening the status now opens that sidebar (the drawer, on Android) and puts the tab in focus. Before, on a phone it changed the hidden tab and nothing changed on screen.

**Testing the status window** (Android phone such as a Galaxy S25, and computer, on a test vault)
1. After updating, close and reopen Obsidian. The status panel doesn't open by itself, and no *Sync status* tab is left in a sidebar (on the phone, open the left drawer to check).
2. Tap the **Sync status** ribbon icon (or run the command). A window titled *Sync status* opens over the note, fits the screen with no part cut off, and scrolls if it is long.
3. Close it with the **X** (on the computer, **Esc** also works): you are back on the same note.
4. **Android back button:** open the window again and press the phone's back button (or use the back gesture). The window closes and you are back on the note, without leaving the vault.
5. Open the window twice in a row (ribbon icon, then the command): only one window is shown.
6. Optional, with a conflict copy in the vault: in the window, tap **Open** next to the copy. The window closes and the copy opens as a note.

**Testing the side panel option** (Android phone and computer, on a test vault)
1. In **Settings → GitFerry → This device only → Where the status panel opens**, choose **Side panel on the left** on the phone and **Side panel on the right** on the computer.
2. Close the sidebar (on the phone, the drawer). Tap the **Sync status** ribbon icon.
3. On the phone, the left drawer slides open with the *Sync status* tab shown and in focus. Before, nothing changed on screen. On the computer, the right sidebar opens with the tab selected.
4. Choose **Window over the notes (default)** again: the side tab is closed and the ribbon icon opens the window.

## 0.1.1-beta.11 (2026-12-24)

> **Beta (pre-release).** Keep a backup of your vault and try it on a test vault first.

> **Token.** In our Android tests a **fine-grained** token did not sync, and a **classic** token worked well. With a fine-grained token, check **Repository access** (your vault repository selected) and **Contents: Read and write**. With a classic token, use only the `repo` scope and a short expiration, and revoke it when you stop testing.

> **Updating from 0.1.1-beta.5 or earlier on a phone:** the phone's default limit is 20 MB per file since 0.1.1-beta.6 (it was 25 MB for downloads). A file of 20 to 25 MB that the phone already downloaded is suspended there: nothing is lost, and raising the phone's limit to 25 keeps syncing it.

**Status panel and dialogs**
- **Shorter warnings that name the button.** *Not set up* showed *Add an access token in Settings → GitFerry.* in the link color (clicking it did nothing) and, below it, *Run the setup wizard…*, which said the same again. It now reads *No access token set. Click **Open settings**.*, with the exact name of the button next to it; only the button acts, and the repeated line is gone. The other reasons that block sync, the token expiry warning (*Click **Create a new token***) and the error card's hints follow the same pattern.
- **Warnings no longer look like links.** They keep the emphasis in the normal text color (for example *Paused until…* and the last sync's result).
- **Dialog buttons fit narrow screens.** On a phone, the *Large deletion detected* buttons ran past the dialog: the first was cut off on the left and the other two went past the right edge. Dialog button rows now wrap, and on a phone or a narrow window they stack at full width (cancel first, the button that deletes last), in every GitFerry dialog with two or more buttons.

**Testing the short warnings** (computer, on a test vault)
1. In **Settings → GitFerry**, remove the access token (or use a test vault with none) and open the status panel.
2. The card says *No access token set. Click **Open settings**.* in one line, with the button name in bold, and the **Open settings** button is next to it. The line *Run the setup wizard…* no longer appears below it.
3. The warning text is not a link: it has the normal text color, no hand cursor, and clicking it does nothing. Clicking **Open settings** opens GitFerry's settings.
4. Optional: with a token that expires in less than a week, the panel says *Your token expires in N day(s). Click **Create a new token**.*, and that button opens the page for a new token.

**Testing the stacked dialog buttons** (Android phone such as a Galaxy S25, dark theme, on a test vault)
1. **Large deletion:** in a test vault with sync working, delete 20 or more notes at once on the phone and tap **Sync now**.
2. The *Large deletion detected* dialog shows its three buttons stacked, one per line, at full width: **Cancel sync** on top, **Sync but skip deletions** in the middle, **Delete them** at the bottom. No button is cut off or past the edge, and the dialog doesn't cover the panel beside it. Tap **Cancel sync** to keep the notes (or restore them afterwards).
3. **Conflict:** edit the same line of one note differently on the phone and on the computer, sync the computer, then sync the phone. In the conflict dialog, the buttons under *Or take a whole file* (**This device**, **Repository** and the others) are stacked and all inside the screen; each one responds to a tap.
4. On the computer with a wide window, the same dialogs keep their buttons on one line.

## 0.1.1-beta.10 (2026-12-24)

> **Beta (pre-release).** Keep a backup of your vault and try it on a test vault first.

> **Token.** In our Android tests a **fine-grained** token did not sync, and a **classic** token worked well. With a fine-grained token, check **Repository access** (your vault repository selected) and **Contents: Read and write**. With a classic token, use only the `repo` scope and a short expiration, and revoke it when you stop testing.

> **Updating from 0.1.1-beta.5 or earlier on a phone:** the phone's default limit is 20 MB per file since 0.1.1-beta.6 (it was 25 MB for downloads). A file of 20 to 25 MB that the phone already downloaded is suspended there: nothing is lost, and raising the phone's limit to 25 keeps syncing it.

**Security fixes from the beta-cycle audit**
- **Automatic retry after a timeout waits for the old request.** When GitHub didn't respond in time, the retry now waits at least that request's time limit (up to 20 minutes for a big file), and "the network is back" no longer brings it sooner. The old request can still be running, and retrying earlier could hold a big file twice in a phone's memory.
- **The retry wait starts over after an error that needs you.** A bad token or a missing permission ends the series, so the next network drop waits 1 minute again instead of 15 or 30.
- **The stored encryption key is hidden from the log**, the run history and the copied diagnostics, like tokens.
- **The install lines require all three files in `SHA256SUMS`.** An incomplete or empty list now stops the install (before, the Windows line copied the files without any check). The README also shows how to check the build attestation with `gh attestation verify`.

**Project**
- **Development tools updated** (esbuild 0.28, Obsidian type definitions 1.16, Obsidian's lint rules 0.6). They don't change the plugin.
- **TypeScript 6.0.** The type checker became stricter; three small spots were adjusted without changing behavior.

**Testing the automatic retry** (Android phone, on a test vault)
1. **Turn Wi-Fi off** (and mobile data, if on) and tap **Sync now** in the status panel.
2. The error card says *Check your internet connection.* and *It will try again by itself at HH:MM* (about 1 minute ahead).
3. Wait without touching anything: after each failure the time moves further ahead (1, 2, 5, 15 minutes, then every 30).
4. **Turn Wi-Fi back on**: within a few seconds (or, if Android doesn't tell Obsidian the network is back, at the time on the card) the sync runs on its own and the card goes away.
5. With Wi-Fi off again, tap **Sync now**, then use a wrong token (or remove the repository permission) so the error says it needs you, fix it, and turn Wi-Fi off again: the next retry is about 1 minute ahead again, not 15 or 30.
6. **Timeout with a big file (hard to reproduce, optional):** with a 15 to 20 MB file to upload and a weak connection, if the card says *GitHub did not respond within N s*, the retry time on the card must be at least N seconds later (a few minutes for a big file), and turning Wi-Fi off and on must not bring it sooner.

**Testing the install lines** (Linux Mint and Windows, on a test vault)
1. Run the Linux line (or the PowerShell line on Windows) from the README with your test vault path.
2. It must print `OK` for `main.js`, `manifest.json` and `styles.css` and install the three files. If it stops with *SHA256SUMS does not list ...* or *SHA-256 mismatch*, nothing was installed: report it.
3. Refusing an incomplete or empty `SHA256SUMS` is covered by automated tests that run the exact README lines (Linux and macOS, and the PowerShell line in a container); on a real Windows only the normal install above needs checking.

**Testing the encryption key in the diagnostics** (any device with encryption on)
1. Use **Copy diagnostics (for a bug report)** and paste it somewhere private.
2. The text must not contain your encryption passphrase or any long random-looking key; tokens and the stored key show as `[token]`.

**Testing *Custom…* in the pause menu** (Android phone such as a Galaxy S25, and computer)
1. Tap **Pause** → **Custom…**: the dialog opens with the month calendar, today selected, and the time wheels below.
2. Turn the hour and minute wheels with your finger (on a computer: mouse wheel, dragging, or the arrow keys after Tab): each wheel stops exactly on a value.
3. Pick today, a time a few minutes ahead, and tap **Pause**: the card says *Paused until* that time. A time that already passed today is refused.
4. Switch to the **dark theme** (Settings → Appearance) and open *Custom…* again: the selected day, today, the disabled days and the value in the middle of the wheels must stay readable.

**Testing the 20 MB phone limit** (on a test vault, on the phone)
1. Put a file bigger than 20 MB in the repository (from a computer) and sync the phone: it isn't downloaded, and the status panel lists it with the reason. Nothing is deleted.
2. Copy a file bigger than 20 MB into the vault on the phone and sync: it isn't uploaded, and the panel says its sync is suspended and how to allow it.

**Testing on Windows** (on a test vault, not your real vault)
1. Install with the PowerShell line from the README (it checks `SHA256SUMS`), or with BRAT.
2. Run the first sync with an existing repository and check that notes, folders and attachments arrive.
3. Edit a note on Windows and on another device, sync both and check the merge.
4. On another device, rename a note to a name Windows doesn't accept (such as `a:b.md`): Windows keeps the old name and the status panel shows the name to fix.
5. Also try on Windows the automatic retry (unplug the cable or turn the network off), *Custom…* with mouse and keyboard, and the **dark theme**.

## 0.1.1-beta.9 (2026-12-24)

> **Beta (pre-release).** Keep a backup of your vault and try it on a test vault first.

> **Token.** In our Android tests a **fine-grained** token did not sync, and a **classic** token worked well. With a fine-grained token, check **Repository access** (your vault repository selected) and **Contents: Read and write**. With a classic token, use only the `repo` scope and a short expiration, and revoke it when you stop testing.

> **Updating from 0.1.1-beta.5 or earlier on a phone:** the phone's default limit is 20 MB per file since 0.1.1-beta.6 (it was 25 MB for downloads). A file of 20 to 25 MB that the phone already downloaded is suspended there: nothing is lost, and raising the phone's limit to 25 keeps syncing it.

**Status panel**
- **Custom pause with a calendar and time wheels.** *Custom…* in the **Pause** menu no longer shows two fields that each open the system picker: the dialog now has the month's calendar already open (today selected; past days and days beyond the 7-day limit are disabled) and, below it, the time on scrolling wheels for hour and minute that snap into place, plus an AM/PM wheel when the device's language uses 12-hour time. It works with touch on phones, with the mouse wheel or by dragging on computers, and with the keyboard (arrow keys), with labels for screen readers. A time in the past is still refused, and so is anything beyond 7 days. Colors come from the Obsidian theme (light, dark and community themes).
- **Automatic retry after a failure, instead of a "Try again" button.** The error card in the status panel no longer has its **Try again** button. It ran the same sync as **Sync now** and, tapped right after a network drop, often failed again while the connection was still coming back. Now a failure that usually passes by itself (no connection, GitHub not responding, a server error, another device syncing at the same moment) is retried by itself after 1, 2, 5, 15 and then every 30 minutes, and the card says at what time. When the system reports that the network is back, the retry runs a few seconds later. It doesn't retry while paused or in battery saver, and the card says why. **Sync now** still tries right away.
- **Android network errors read as "no connection".** A short Wi-Fi drop on Android ("UnknownHostException" and similar) showed as a generic "Sync failed"; it is now recognized as a connection problem.
- **Diagnostics keep the last failure.** *Last error* in the copied diagnostics said "none" as soon as a later sync worked, hiding the cause. It now shows the most recent failure with its time and trigger, marked as resolved, plus the state of the automatic retry.

**Testing Custom… in the pause menu** (Android phone, such as a Galaxy S25, and computer)
1. Tap **Pause** → **Custom…**: the dialog opens with this month's calendar, today selected, and the time wheels below it.
2. Past days and days more than 7 days ahead look disabled and can't be picked. Use the arrows to go to the next month when the 7 days cross into it.
3. Spin the hour and minute wheels with your finger (on the computer: mouse wheel, dragging, or the arrow keys after Tab): each wheel stops exactly on a value, without stopping between two numbers.
4. On a phone set to 24-hour time there are two wheels; on a language with 12-hour time (English on the computer, for example) there is a third AM/PM wheel. Note what you see.
5. Pick today, a time a few minutes ahead, and tap **Pause**: the card says *Paused until* that time. Pick a time that already passed today: the dialog refuses it and nothing is paused.
6. Pick tomorrow at 9:00: the card says *Paused until* with tomorrow's day. Tap **Resume**.
7. Switch to the **dark theme** (Settings → Appearance) and open *Custom…* again: the selected day, today, the disabled days and the value in the middle of the wheels must stay readable, with enough contrast. If you use a community theme, try it too.
8. Tell us if the dialog doesn't fit on the screen, if the keyboard opens without being asked, or if a wheel is hard to spin.

**Testing the automatic retry** (Android phone, a test vault)
1. Turn **Wi-Fi off** (and mobile data, if it is on) and tap **Sync now** in the status panel.
2. The error card says *Check your internet connection.* and *It will try again by itself at HH:MM* (about 1 minute ahead). There is no **Try again** button anymore.
3. Wait without touching anything: after each failure the time moves further ahead (1, 2, 5, 15 minutes, then every 30). *Next sync* in the panel shows the same time.
4. Turn **Wi-Fi back on**: within a few seconds (or, if Android doesn't tell Obsidian the network is back, at the time on the card) the sync runs by itself and the card disappears. In the list of recent syncs it appears as *automatic retry*.
5. Turn Wi-Fi off again, tap **Sync now**, then **Pause** (any option): the card says it won't try again by itself because sync is paused. Tap **Resume**.
6. After it works again, use **Copy diagnostics (for a bug report)**: the *Last error* line shows the failure with its time, marked as resolved, instead of *none*.

**Testing the version warning** (devices on different versions)
1. Keep one device on 0.1.1-beta.8 (or older) and update another to 0.1.1-beta.9; sync both.
2. Open the status panel on the updated device: under *Devices*, a card *Devices on different versions* lists **this device first**, then the others, **oldest first**, one per line.
3. Each row has the name on the left (long names take at most two lines) and the version in a **chip** on the right, aligned with the other chips; under the name it says *older* or *newer*.
4. Switch to the **dark theme**: the card, the chips and the warning icon stay readable.
5. Update every device to 0.1.1-beta.9 and sync: the card disappears.

**Testing the 20 MB phone limit** (a test vault, on a phone)
1. Put a file larger than 20 MB in the repository (from a computer) and sync the phone: it is not downloaded, and the status panel lists it with the reason. Nothing is deleted.
2. Copy a file larger than 20 MB into the vault on the phone and sync: it is not sent, and the panel says sync of that file is suspended and how to release it.
3. Rename or delete that file on the phone and sync: the repository and your other devices still have it.

**Testing on Windows** (a test vault, not your real one)
1. Install with the PowerShell line in the README (it checks `SHA256SUMS`), or with BRAT.
2. Run the first sync with an existing repository and check that notes, folders and attachments arrive.
3. Edit a note on Windows and on another device, sync both, and check the merge.
4. Rename a note to a name Windows can't store on another device (such as `a:b.md`): Windows keeps the old name and the status panel lists the name to fix.
5. Try **Custom…** (calendar, wheels with the mouse and the keyboard, AM/PM?), the automatic retry (unplug the network), the version card and the **dark theme** on Windows too.

## 0.1.1-beta.8 (2026-12-23)

> **Beta (pre-release).** Keep a backup of your vault and try it on a test vault first.

> **Token.** In our Android tests a **fine-grained** token did not sync, and a **classic** token worked well. With a fine-grained token, check **Repository access** (your vault repository selected) and **Contents: Read and write**. With a classic token, use only the `repo` scope and a short expiration, and revoke it when you stop testing.

> **Updating from 0.1.1-beta.5 or earlier on a phone:** the phone's default limit is 20 MB per file since 0.1.1-beta.6 (it was 25 MB for downloads). A file of 20 to 25 MB that the phone already downloaded is suspended there: nothing is lost, and raising the phone's limit to 25 keeps syncing it.

**Status panel**
- **Custom pause picks the moment it ends.** *Custom…* in the **Pause** menu now asks for the date and time automatic sync comes back, with the device's own calendar and clock (they show the device's format, such as 24-hour or AM/PM), instead of hours and minutes. An empty date means today. A time in the past (or the current minute) is refused, and so is anything more than 7 days ahead, with the latest allowed time in the message. The other four choices are unchanged.
- **Clearer warning when devices run different versions.** Instead of one long sentence, a card lists this device first and then each other device on its own line, with its version in a chip on the right and the word *older* or *newer*, oldest first, on the phone and on the computer.

**Testing Custom… in the pause menu** (Android phone and computer)
1. Tap **Pause** → **Custom…**: a dialog asks for a **Date** and a **Time**.
2. Tap **Date**: the device's own calendar opens. Days more than 7 days ahead can't be picked (on the computer, month and year may look grey and fixed when the 7 days fit in the same month: that is expected).
3. Tap **Time**: the device's own clock opens. On Android it should follow the phone's 24-hour setting; on the computer it follows the system language (12-hour with AM/PM in English, 24-hour in Portuguese). Note what you see.
4. Leave the date empty, pick a time a few minutes ahead and tap **Pause**: the status card says *Paused until* that time, today.
5. Pick a time that already passed today: *Choose a time in the future.* appears and nothing is paused. Leave the time empty: *Choose a time.*
6. Pick a date 7 days ahead and a time later than now: the message says it is more than 7 days and shows the latest allowed time.
7. Pick tomorrow at 9:00: the card says *Paused until* with tomorrow's day. Tap **Resume**.
8. If a field does **not** open a picker (only a keyboard, or nothing), write down which field and on which device.

**Testing the version warning** (devices on different versions)
1. Keep one device on 0.1.1-beta.7 (or older) and update another to 0.1.1-beta.8; sync both.
2. Open the status panel on the updated device: under *Devices*, a card *Devices on different versions* lists **this device first**, then the others, **oldest first**, one per line.
3. Each row has the name on the left (long names take at most two lines) and the version in a **chip** on the right, aligned with the other chips; under the name it says *older* or *newer*.
4. Switch to the **dark theme** (Settings → Appearance): the card, the chips and the warning icon stay readable.
5. The device list below the card repeats the same devices with their version and last sync. Tell us if the repetition bothers you.
6. Update every device to 0.1.1-beta.8 and sync: the card disappears.

**Testing the 20 MB phone limit** (a test vault, on a phone)
1. Put a file larger than 20 MB in the repository (from a computer) and sync the phone: it is not downloaded, and the status panel lists it with the reason. Nothing is deleted.
2. Copy a file larger than 20 MB into the vault on the phone and sync: it is not sent, and the panel says sync of that file is suspended and how to release it.
3. Rename or delete that file on the phone and sync: the repository and your other devices still have it.

**Testing on Windows** (a test vault, not your real one)
1. Install with the PowerShell line in the README (it checks `SHA256SUMS`), or with BRAT.
2. Run the first sync with an existing repository and check that notes, folders and attachments arrive.
3. Edit a note on Windows and on another device, sync both, and check the merge.
4. Rename a note to a name Windows can't store on another device (such as `a:b.md`): Windows keeps the old name and the status panel lists the name to fix.
5. Try **Custom…** (which time format does Windows show?), the version card and the **dark theme** on Windows too.

## 0.1.1-beta.7 (2026-12-23)

> **Beta (pre-release).** Keep a backup of your vault and try it on a test vault first.

> **Token.** In our Android tests a **fine-grained** token did not sync, and a **classic** token worked well. With a fine-grained token, check **Repository access** (your vault repository selected) and **Contents: Read and write**. With a classic token, use only the `repo` scope and a short expiration, and revoke it when you stop testing.

> **Updating from 0.1.1-beta.5 or earlier on a phone:** the phone's default limit is 20 MB per file since 0.1.1-beta.6 (it was 25 MB for downloads). A file of 20 to 25 MB that the phone already downloaded is suspended there: nothing is lost, and raising the phone's limit to 25 keeps syncing it.

**Status panel**
- **Device list fixed for long names.** A long device name no longer pushes the **⋮** button below it: each row shows the name (up to two lines), then the plugin version and last sync on a second line (for example *0.1.1-beta.4 · 20 h ago*), and the ⋮ stays at the right, centered, on phones and on desktop. *This device* moved to that second line.
- **Review** lost its ellipsis (*Review…* is now *Review*).
- **Pause with choices, still one button.** **Pause** opens a menu: 30 minutes, 1 hour, until tomorrow at 8:00 (device time; before 8:00 it reads *Until 8:00* and ends that same morning), until I resume, or custom (hours and minutes, 1 minute to 7 days; invalid values are refused with a message). While paused, the status card says until when (*Paused until 15:30*) and the button becomes **Resume**. The same menu is in *This device only*. The pause survives restarting Obsidian and ends by itself; with an automatic sync on, GitFerry syncs as soon as it ends.

**Project**
- **Dependabot** watches dependencies: security alerts and fixes, plus weekly update pull requests for npm and GitHub Actions, grouped and with a 7-day wait for new releases. Nothing changes in the plugin itself.

**Testing the pause menu** (phone and computer)
1. Tap **Pause** in the status panel: a menu opens with **30 minutes**, **1 hour**, **Until tomorrow (8:00)**, **Until I resume** and **Custom…**. The panel gets no new buttons.
2. Choose **1 hour**: the status card says *Paused until* and the time, and the button becomes **Resume**. Tap **Resume**: the pause ends.
3. Before 8:00 in the morning (for example right after midnight), open the menu: the third item reads **Until 8:00**, and the pause ends at 8:00 that same morning. After 8:00 it reads **Until tomorrow (8:00)**.
4. **Custom…**: type 0 hours and 0 minutes, then `1.5`, then 200 hours: each time a red message explains the problem and nothing is paused. Then 2 hours 30 minutes: it pauses until then.
5. Choose **Until I resume**, quit Obsidian completely and open it again: it is still paused (*Paused until you resume*). Resume it.
6. The same **Pause** menu is in Settings → *This device only*.

**Testing the device list** (a device with a long name)
1. Give a device a long name (Settings → *Device name*, for example *Linux Mint - My Laptop Name*) and sync it.
2. On another device, open the status panel: the name takes at most two lines, the version and last sync are on the line below (*0.1.1-beta.7 · 5 min ago*), and the **⋮** button stays at the right, centered on the row, on the phone and on the computer.
3. **Review** has no ellipsis.

**Testing the 20 MB phone limit** (a test vault, on a phone)
1. Put a file larger than 20 MB in the repository (from a computer) and sync the phone: it is not downloaded, and the status panel lists it with the reason. Nothing is deleted.
2. Copy a file larger than 20 MB into the vault on the phone and sync: it is not sent, and the panel says sync of that file is suspended and how to release it.
3. Rename or delete that file on the phone and sync: the repository and your other devices still have it.

**Testing on Windows** (a test vault, not your real one)
1. Install with the PowerShell line in the README (it checks `SHA256SUMS`), or with BRAT.
2. Run the first sync with an existing repository and check that notes, folders and attachments arrive.
3. Edit a note on Windows and on another device, sync both, and check the merge.
4. Rename a note to a name Windows can't store on another device (such as `a:b.md`): Windows keeps the old name and the status panel lists the name to fix.
5. Try the pause menu and the device list above on Windows too, and the **dark theme** (Settings → Appearance).

## 0.1.1-beta.6 (2026-12-22)

> **Beta (pre-release).** Keep a backup of your vault and try it on a test vault first.

> **Token.** In our Android tests a **fine-grained** token did not sync, and a **classic** token worked well. With a fine-grained token, check **Repository access** (your vault repository selected) and **Contents: Read and write**. With a classic token, use only the `repo` scope and a short expiration, and revoke it when you stop testing.

> **If you are updating on a phone:** the phone's default limit is now 20 MB per file (it was 25 MB for downloads). A file of 20 to 25 MB that the phone already downloaded becomes suspended there: nothing is lost, and raising the phone's limit to 25 keeps syncing it.

**Status panel**
- **Buttons are aligned**, on phones and on desktop at any width: each group is an even grid (same width and height, Material 3 style), **Sync now** takes the whole row, and the history filters are one segmented button.
- **The refresh button no longer looks like "sync"**: it is an icon in the corner of the status card, named *Refresh panel*, with a tip saying it checks GitHub again and doesn't sync.
- **Device actions moved to a ⋮ menu** on each device's row: **Hide**, **Show again**, **Join with…** and **Separate** are all still there.

**Fixes for issues of the original plugin** (reviewed one by one before fixing)
- **Big files no longer close Obsidian on phones** (issues #1 and #2 of Vault Sync for Git). Phones now skip files over **20 MB** in both directions: a bigger file on the phone is not read or sent, and a bigger file in the repository stays there, on demand. Skipped files are listed with the reason, in the sync result and in the status panel, and are never deleted on either side. Change the limit in *This device only* (**Skip sending files larger than this many megabytes**; 0 = only the general limit). Desktops keep the general limit (50 MB by default). Big files are now sent one at a time. The phone's download limit default changes from 25 MB to 20 MB.
  - **Sync is suspended on the phone for a file over its limit**: its changes, renames and deletions are not synced from that phone, so renaming or deleting it there never removes it from the repository or your other devices. The status panel says so and how to release it: raise the limit in *This device only*, or change the file on a computer.
  - **If you are updating:** a file of 20 to 25 MB that a phone already downloaded becomes suspended on that phone (the old download limit was 25 MB). Nothing is lost; raise the phone's limit to 25 to keep syncing it there.
- **Pending no longer lists a note created and deleted before syncing** (issue #3). A note that was synced and then deleted is still listed, as a pending deletion.
- **Repositories in Git's SHA-256 object format are refused with a clear message**, before anything is sent or deleted (issue #7). GitFerry checks files with SHA-1 ids and can't sync them safely yet; full support is planned.

**Testing the 20 MB phone limit** (a test vault, on a phone)
1. Put a file larger than 20 MB in the repository (from a computer) and sync the phone: it is not downloaded, and the status panel lists it with the reason. Nothing is deleted.
2. Copy a file larger than 20 MB into the vault on the phone and sync: it is not sent, and the panel says sync of that file is suspended and how to release it.
3. Rename or delete that big file on the phone and sync: the repository and your other devices still have it under the old name.
4. In *This device only*, raise the limit above the file's size and sync: it syncs normally.
5. On a computer, a file of 40 MB (under the general 50 MB limit) still syncs.

**Testing the status panel** (phone and computer)
1. Buttons line up in even columns, with the same height, on the phone and on the computer; resize the window or the side panel and they stay aligned. **Sync now** takes the whole row; the history filters (All, Errors, Skipped, Conflicts) are one row.
2. The refresh icon in the corner of the status card shows *Refresh panel* when you hover or long-press it, and does not start a sync.
3. Each other device's row has a **⋮** button: it opens **Hide** and **Join with…** (and **Separate** for joined names). A hidden device offers **Show again**. This device's row has no ⋮ unless it has joined names.
4. With the keyboard: Tab reaches the ⋮ button with a visible focus ring, and Enter opens the menu under it.
5. **Dark theme** (Settings → Appearance → Dark) and, if you use one, a community theme: the buttons stay readable, aligned and with visible focus. These were not checked before release.

## 0.1.1-beta.5 (2026-12-22)

> **Beta (pre-release).** Keep a backup of your vault and try it on a test vault first.

> **Token.** In our Android tests a **fine-grained** token did not sync, and a **classic** token worked well. With a fine-grained token, check **Repository access** (your vault repository selected) and **Contents: Read and write**. With a classic token, use only the `repo` scope and a short expiration, and revoke it when you stop testing.

**New: manage the device list** (status panel → *Devices*). Until now the list came only from the latest commits, so devices no longer in use stayed on it, a renamed device showed up twice, and a device still on Vault Sync for Git counted in the "different versions" warning.
- **Devices with no sync for more than 30 days are hidden** by default. Choose 7, 30, 90 or 365 days in the panel.
- **Hide** takes a device off the list by hand.
- **Join with…** joins an old name to the new name of the same device, so a renamed laptop is one device again. **Separate** undoes it.
- Hidden devices are always counted under *N hidden devices*, with the reason and **Show again**.
- **The version warning only counts active, visible devices.**
- These choices apply on **every device**: they are saved in the repository (`.vault-sync/devices.json`, next to the encryption marker). The file holds only device names and the number of days, never a token, and never appears in your vault. Saving makes a small commit with only that file. It is not available on a device in pull-only mode.
- Nothing was removed from the panel.

**Security**
- A device list file larger than 256 KB in the repository is refused from its size, before it is downloaded, and the defaults are used. The next choice saves a small file over it.

**Testing on Windows** (a test vault, not your real one)
1. Install with the PowerShell line in the README (it checks `SHA256SUMS`), or with BRAT.
2. Run the first sync with an existing repository and check that notes, folders and attachments arrive.
3. Edit a note on Windows and on another device, sync both, and check the merge.
4. Rename a note to a name Windows can't store on another device (such as `a:b.md`): Windows keeps the old name and the status panel lists the name to fix.
5. Open the status panel from the ribbon icon, the command and the *Open status* button in the settings.

**Testing the device list** (on two devices)
1. Rename a device (Settings → *Device name*) and sync: the old and new names show up as two devices.
2. On that device, use **Join with…** on the old name and pick the new name: one device remains, with "also: old name".
3. **Hide** a device on one device, sync the other, open its panel: it is hidden there too, under *N hidden devices*.
4. Change the days to 7: devices with no sync for a week move to the hidden list. Put it back to 30.
5. A device still on Vault Sync for Git that hasn't synced for more than 30 days no longer appears in the version warning.

## 0.1.1-beta.4 (2026-12-22)

> **Beta (pre-release).** Keep a backup of your vault and try it on a test vault first.

> **Token.** In our Android tests a **fine-grained** token did not sync, and a **classic** token worked well. With a fine-grained token, check **Repository access** (your vault repository selected) and **Contents: Read and write**. With a classic token, use only the `repo` scope and a short expiration, and revoke it when you stop testing.

**The Central is easy to find on phones** (in the 0.1.1-beta.3 test on Android it was found only through the command palette)
- **A tab in the left sidebar on phones**, next to the file explorer, so the Central opens with no note open. Choose the left or right sidebar, or *Only when opened*, in Settings → *This device only* → *Status panel tab*. Phones default to the left sidebar, desktop to *Only when opened*.
- **Open status button** at the top of GitFerry's settings.
- **Git-shaped icons:** the status panel uses a Git branch (instead of a heartbeat), sync uses two compared versions (instead of circular arrows, which looked like Obsidian Sync), and history uses a commit. If your Obsidian is too old to have an icon, the previous one is used.
- **A mark on the ribbon icon:** a dot when it needs attention (or is paused) and a "!" on an error, so the state doesn't depend on color alone.
- **Commands have icons**, so *Open sync status panel* no longer shows "?" in the mobile toolbar.
- **Nothing was taken away:** the ribbon icon, the command and the status bar still open the Central as before. The tab and the button are additions.

**Fixed (found in our own review)**
- Switching the tab's side quickly, or several starts at once, no longer leaves two tabs: the tab changes run one at a time and extra tabs are closed.

**Testing on a phone** (a test vault, not your real one)
1. Install this pre-release with BRAT (or copy `main.js`, `manifest.json` and `styles.css` into `.obsidian/plugins/gitferry/`).
2. With no note open, open the left sidebar: the Central must be there as a tab.
3. The ribbon icon must still be there, as a Git branch, with a dot or "!" when something needs you.
4. *Open sync status panel* in the mobile toolbar or command palette must show an icon, not "?".
5. Settings → GitFerry: the **Open status** button at the top must open the Central.
6. Switch *Status panel tab* between left and right a few times quickly: only one tab must remain.

## 0.1.1-beta.3 (2026-12-21)

> **Beta (pre-release).** Keep a backup of your vault and try it on a test vault first.

> **Token.** In our Android tests a **fine-grained** token did not sync, and a **classic** token worked well. With a fine-grained token, check **Repository access** (your vault repository selected) and **Contents: Read and write**. With a classic token, use only the `repo` scope and a short expiration, and revoke it when you stop testing.

**New: the GitFerry Central** (the status panel, opened from the ribbon icon)
- **Now:** one clear state (not set up, syncing, needs attention, paused, error, conflicts, never synced, up to date). The ribbon icon changes with it.
- **Sync now is always visible.** When a setting blocks sync, the button is disabled with the reason, and the button that fixes it sits next to it.
- **Next sync:** when and why (paused until, battery saver, after your edit, interval, on start or resume, manual only).
- **Last sync** and a **history** of the last 20 runs, with filters All, Errors, Skipped and Conflicts. The history stays on this device, in the plugin's folder, which never syncs.
- **Explained messages:** each error shows what it means and what to do.
- **Skipped files** with the reason, and **Try again** for reasons that can pass (edited during the sync, left out in the review, and similar), only inside the sync scope.
- **Diagnostics:** view log, copy diagnostics (the token is removed, now also by its exact text), **copy the next sync plan** (file names and counts, never content; with encryption, counts only) and one **Clear log and history** button.

**Fixed**
- **Try again respects the review:** with *Review before manual sync* on, *Try again* opens the review with that file only, instead of sending it straight away.
- **Clear log and history in the settings asks for confirmation**, like the Central.

**Testing the Central** (a test vault, not your real one; on desktop and Android)
1. Install this pre-release with BRAT (or copy `main.js`, `manifest.json` and `styles.css` into `.obsidian/plugins/gitferry/`).
2. Open the panel from the ribbon icon. Sync a few times and check *Now*, *Next sync*, *Last sync* and the history filters.
3. Remove the token for a moment: *Sync now* must stay visible but disabled, with the reason and a fix button next to it. Put the token back.
4. **Try again with review:** turn on *Review before manual sync*, edit a note while a sync is running so it gets skipped, then tap *Try again* next to it. The review must open with that file only.
5. **Clear in the settings:** Settings → Sync log → *Clear log and history* must ask before clearing.
6. **Speed on a big vault:** on a phone with a large vault (thousands of notes), type for a while and watch the status bar and the typing. Report it if it gets slow.
7. *Copy the next sync plan* with and without encryption: with encryption, only counts.

## 0.1.1-beta.2 (2026-12-20)

> **Beta (pre-release).** Keep a backup of your vault and try it on a test vault first.

> **Token.** In our Android tests a **fine-grained** token did not sync, and a **classic** token worked well. With a fine-grained token, check **Repository access** (your vault repository selected) and **Contents: Read and write**. With a classic token, use only the `repo` scope and a short expiration, and revoke it when you stop testing.

**Fixed**
- **An edit made right after an interrupted sync no longer becomes a conflict copy** ("phantom commit", [#2](https://github.com/lukasuvinha/GitFerry/issues/2), inherited from Vault Sync for Git). When GitHub applied a sync but its answer was lost (network drop, or the app closed at that moment), the next sync treated your own upload as someone else's change. The device now records the commit it is publishing before moving the branch, and the next sync recognizes it.
- **A sync can no longer stay "in progress" forever.** Every GitHub request now has a time limit (30 s for reads, longer for big files, growing with their size). When GitHub doesn't answer in time, the sync stops with "GitHub did not respond within N s. Nothing was lost; try again." and the next sync tries again.
- **Restore, Upgrade encryption and Remove unencrypted files** no longer report an error when GitHub applied the change but its answer was lost; they check the branch first. After an encryption upgrade, the device only switches format if GitHub did.
- A sync that was cut by the time limit and whose answer reaches GitHub late is recognized too, instead of turning an edit made in between into a conflict copy.
- A sync state file edited outside the plugin can no longer make it call other GitHub API addresses with your token: saved commit and file ids are checked, and a state that fails the check starts from a fresh baseline (nothing is deleted).

**New**
- **Automatic syncs that are skipped say why:** an attention icon in the status bar, one notice per cause (following the notification level), and the status panel names the cause with the button that fixes it.
- **Test the token checks writing too:** the Test button and the setup wizard create an empty blob to prove write permission; nothing from the vault leaves the device. An archived repository is shown as archived, not as a token error.
- **The sync log survives restarts:** the last 200 lines are kept in the plugin's folder (which never syncs), with the token removed from each line. *View log* and *Clear log* in the settings.
- **Shared folders without encryption** get a red badge in the settings and the status panel, and sharing one asks for confirmation (in a public repository, you type the folder name).

**Docs**
- The documentation is in English with a Portuguese (Brazil) version alongside.

**Testing on Android** (a test vault, not your real one)
1. Install this pre-release with BRAT (or copy `main.js`, `manifest.json` and `styles.css` into `.obsidian/plugins/gitferry/`), on an empty test vault and a new private test repository.
2. Sync a few notes, then switch between Wi-Fi and mobile data during a sync, and send Obsidian to the background while it syncs.
3. What to look for: the sync icon never spins forever; if the network stalls you see "GitHub did not respond within N s"; edit a note right after an interrupted sync and sync again: no "(conflict …)" copy appears.
4. Settings → *View log* shows what happened, with times. Copy it into an issue if something looks wrong (the token is already removed).

## 0.1.1-beta.1 (2026-12-13)

> **Beta (pre-release).** Keep a backup of your vault and try it on a test vault first.

> **Token.** In our Android tests a **fine-grained** token did not sync, and a **classic** token worked well. With a fine-grained token, check **Repository access** (your vault repository selected) and **Contents: Read and write**. With a classic token, use only the `repo` scope and a short expiration, and revoke it when you stop testing.

**Fixed**
- A token that can read the repository but not write to it (a fine-grained token without *Contents: Read and write*, or a public repository not selected in the token) now fails with its own message, which names the missing permission: in the notice, the status panel and the log. Before, it showed a generic "access refused".
- A manual sync always shows its result. On phones, a manual sync with nothing to send used to end without any notice.

## 0.1.0 (2026-12-12)

First GitFerry version: a continuation of Vault Sync for Git 1.8.0 (MIT), reduced to GitHub only.

**Changed**
- New identity: plugin id `gitferry`, name GitFerry. Settings, tokens and encryption keys saved by Vault Sync for Git are not carried over; the repository format is unchanged, so an existing repository (encrypted or not) keeps working with the same passphrase.
- GitHub only. The API address is fixed to `api.github.com`: settings, setup links or old values can't send the token to another server. Settings that name another host pause sync with a notice.
- While Vault Sync for Git is turned on in the same vault, GitFerry doesn't sync (two plugins would push to the same branch).
- Sign in with GitHub is hidden until GitFerry's own GitHub App is registered; the original plugin's app is no longer used. Paste a fine-grained token meanwhile.
- **Plugin code never syncs** (fixed rule): in a plugin's folder only `data.json` can sync, and only with end-to-end encryption; GitFerry's own folder never syncs. The old exclusion missed other spellings (`MAIN.JS`), helper files and could be undone by an exclude pattern.
- **The sync destination is confirmed on each device;** a destination or shared folder changed through the settings file pauses until confirmed.
- **Plugins turned on through the repository wait for confirmation** on each device; turning one off elsewhere still applies. The waiting list is kept with the sync state.
- **Names shaped like Windows 8.3 short names** (`PLUGIN~1`, `Plan~1.md`) don't sync: on Windows they can lead into `.obsidian` or `.git` under another name.
- **Shared folders are off by default,** turned on per device.

**Removed**
- GitLab (and Sign in with GitLab), Gitea / Forgejo / Codeberg, Bitbucket, GitHub Enterprise and custom API addresses.
- *Install plugin code from official releases* and the *plugin code* switches.
- Backup mirror, conflicts as pull requests, and Git LFS. A repository with LFS pointer files now stops the sync with a message instead of writing pointer text into the vault.

The entries below are the history of Vault Sync for Git, kept for reference.

## 1.8.0 (2026-10-15)

**New**
- **Encrypted files are bound to their names.** New end-to-end encryption uses a newer content format: each file only decrypts under its own path, so someone with write access to the repository can no longer swap two files (or move one to another name) without it showing; the sync reports such a file instead of showing the wrong text. Older files always stay readable.
- **Upgrade encryption** for repositories encrypted before this version (encryption dialog, or Settings → End-to-end encryption): one commit re-encrypts every file with the same passphrase. Other devices switch on their next sync; devices still on plugin versions before 1.8.0 stop syncing (they say the repository uses a newer format) until they update, so update every device first.
- **A folder renamed only by letter case on another device** (`Notes/` → `notes/`) is renamed here in the same sync, also on case-insensitive disks (macOS, Windows, iOS); it used to be skipped there on every sync. Single files renamed by case already worked.

**Fixed**
- A commit, new branch or similar change is no longer sent twice after a server error or a lost answer (the second attempt failed and read as "the branch moved"); the next sync sees what happened.
- Older versions opened from history (to view or restore) are checked to be complete: GitHub and GitLab by the stored file's checksum, Gitea by its length.
- GitLab and Gitea: uploading a note to a path where the repository holds something this plugin doesn't sync (such as a symlink) no longer fails on every sync.
- The status panel no longer briefly counts files moved by the sync itself as edits on this device.
- README links and screenshots use full addresses, so they also work on the plugin's page in Obsidian; `package.json` names the repository, homepage and issue tracker.

## 1.7.5 (2026-10-15)

**Fixed** (from a review of the whole plugin; each bug was reproduced first)
- **Hidden files inside folders could be deleted from the repository.** A hidden file in a normal folder (such as `Notes/.gitignore` or `Notes/.assets/…`) that a sync downloaded wasn't seen by the next scan, which read it as deleted on this device and removed it from the repository. Downloaded files are now found right away.
- **The setup wizard no longer lets automatic syncs run before you finish.** While the wizard was open, switching apps on a phone or the sync timer could start a sync with the chosen repository before your choices were applied, for example uploading a vault you were about to encrypt. Only the wizard's own first sync runs now.
- **No duplicate conflict copies when another device pushes during a sync.** The retry used to treat edits already merged in the first attempt as a new conflict.
- **Phones no longer parse large downloads as text.** Every download on GitLab, Gitea and Bitbucket, and every Git LFS download, was also decoded as JSON, which for a big attachment could use several times its size in memory.
- **Free up space** now lists the freed files as available on demand right away (they only appeared after the next change in the repository).
- **Read-only devices** (*Pull only*) no longer make a conflict copy of the list of enabled plugins whenever another device changes it. Lists of names in settings files (such as enabled plugins) now merge as lists on every device: additions from both sides are kept.
- **Version history, Who last changed this line and Compare** for notes in a shared folder read that folder's repository even before the first sync of a session, and right after adding the folder.
- The on-demand **Download** box also goes away when the download waited for a sync that was already running.
- A sign-in renewal still running from before a new sign-in can no longer overwrite it.
- GitHub: a folder too large for GitHub to list in full stops the sync with a clear message instead of making the unlisted files look deleted.
- Git LFS: pointer files with Windows line endings, or from the old "hawser" spec, are recognised (their text was written into the vault).
- Gitea / Forgejo: the repository picker lists every page on servers that return short pages.

## 1.7.4 (2026-10-14)

**Changed**
- **Sign in with GitHub uses the *Vault Sync for GitHub* GitHub App** (`github.com/apps/vault-sync-for-github`). The app used by 1.7.2 and 1.7.3 was removed, so a device signed in with it shows *Your GitHub sign-in has expired* and needs to sign in once more (Settings → Vault Sync for Git → Sign in), then add the vault repository to the app when asked. Devices that use an access token are not affected.

**Fixed**
- After signing in from the setup wizard, the plugin's settings page kept showing **Sign in**. It now shows that the device is signed in, and it also picks up the repository and other choices made in the wizard.

## 1.7.3 (2026-10-14)

**Changed**
- **The name is back to Vault Sync for Git** (it was *Git Sync & Backup* in 1.7.1 and 1.7.2): the settings tab, commands, messages, README and guides. Nothing else changes: the plugin id (`vault-sync-git`), settings, sign-ins and synced data stay as they are. The repository is now [x-o-r-r-o/vault-sync-git](https://github.com/x-o-r-r-o/vault-sync-git) (earlier addresses redirect), and Sign in with GitHub keeps using the GitHub App registered as *Git Sync & Backup*.

## 1.7.2 (2026-10-14)

**Changed**
- **Sign in with GitHub uses the new *Git Sync & Backup* GitHub App** (`github.com/apps/git-sync-backup`). The old *Vault Sync for Git* app was removed, so a device signed in with it shows *Your GitHub sign-in has expired* and needs to sign in once more (Settings → Git Sync & Backup → Sign in), then add the vault repository to the new app when asked. Devices that use an access token are not affected.
- The README is now a short overview (pitch, screenshots, install, quick start, privacy). The details moved, unchanged, into [Setup](docs/SETUP.md), [Features and commands](docs/FEATURES.md), [Security](docs/SECURITY.md) and [Hosts and limits](docs/LIMITS.md); the project layout moved to [CONTRIBUTING.md](CONTRIBUTING.md).
- The setup wizard's first screen lists every supported host (GitHub, GitLab, Codeberg, Gitea, Forgejo, Bitbucket), in all eight languages.

## 1.7.1 (2026-10-14)

**Changed**
- **New name: Git Sync & Backup** (was *Vault Sync for Git*). Only the name changed: the plugin id (`vault-sync-git`), settings, sign-ins and synced data stay as they are. The repository moved to [x-o-r-r-o/git-sync-backup](https://github.com/x-o-r-r-o/git-sync-backup); the old address redirects. The GitHub App and GitLab application keep their registered name, *Vault Sync for Git*.
- The description now lists every supported host: GitHub, GitLab, Codeberg, Gitea, Forgejo and Bitbucket.
- README: screenshots from an Android phone.

## 1.7.0 (2026-10-13)

**New**
- **History follows renames.** *Version history* and *Who last changed this line* continue past a rename (also through several renames and with end-to-end encryption): versions from before it show the file's old name, and open, compare and restore correctly.
- **Who last changed this line in shared folders**, read from the shared folder's own repository (it was only available for the vault's repository).

**Fixed**
- **GitHub: older versions of some binary files came back altered.** GitHub's file endpoint took certain binary data for UTF-16 text and converted it (an encrypted 60-byte file came back as 90 bytes). Encrypted files then failed to open from history; an unencrypted binary file restored from history could have been written with the wrong bytes. Older versions are now read from the stored blob, byte for byte. GitLab, Codeberg and Bitbucket were checked live and were not affected.

**Fixed (found testing on an Android phone)**
- *End-to-end encryption: turn on or unlock* no longer asks for the passphrase on a device that already has the key. It shows that encryption is on, with *Remove unencrypted copies…*, *Lock this device* and *Close*.
- The *Download* box under an embed of a file that isn't on the device now goes away once the file is downloaded (it stayed until the note was reopened), and its button can't be pressed twice.
- Settings rows with several buttons wrap on phones instead of running off the screen (encryption, files on demand, pause, sign-in).
- Counts in settings (such as files available on demand) no longer go stale on Obsidian 1.13+ when a page is opened from settings search after a sync.

## 1.6.2 (2026-10-13)

**Fixed**
- **Encrypted vaults leaked file names in commit messages.** With end-to-end encryption on, files and their names were encrypted, but the message of each sync still listed the changed paths (and `{{files}}` in a commit template filled them in). Commit messages of encrypted vaults now only give counts (for example "Phone: 1 updated"), conflict pull requests say how many files they hold instead of naming them, and restoring a folder no longer names the folder. Messages of commits made before this version still contain the names; for full privacy start a new, empty repository.

## 1.6.1 (2026-10-13)

**Fixed**
- **Sync could turn itself off on every device.** With settings-folder sync on, a list of enabled plugins without Vault Sync (from a device where it was switched off, or a list read while the plugin was starting) spread to all devices, so sync stopped everywhere after the next restart. A sync now never removes this plugin from the enabled list on a device where it runs, repairs a stale list before syncing, and uploads the repaired list so the repository heals itself.

## 1.6.0 (2026-10-13)

**New**
- **Sync history sidebar.** *Open sync history* (ribbon, command or the status panel's Tools) lists recent syncs of the repository with date, device (from the `Device:` line) and author, 30 at a time with *Load more*. Expand a sync to see its changed files as added, modified, deleted or renamed, with encrypted names shown decrypted; click a file for its diff against the previous version, or restore that file. *Browse files*, *Restore a folder…* and *Restore whole vault* work from any sync. Filter by path; refreshes after every sync; keyboard and touch friendly.
- **Use the repository version of a file.** In *Compare with repository*, in the status panel's list of edited files, from the file menu (*Git: Use repository version*) and as a command: the file on this device is replaced by the repository's latest version after a confirmation. The version on this device goes to the trash first (system trash, else the vault's `.trash`, even when Obsidian is set to delete files permanently), and the next sync uploads nothing for that file. Refused while a sync runs.
- **Changes since the last sync in the editor.** Lines added, changed or deleted since the last sync are marked next to the text, on desktop and mobile. Click or tap a mark for a popover with the last-synced text and **Revert**; commands *Revert this change*, *Go to next change* and *Go to previous change*. The last-synced version is read once (through encryption and large file storage, like a sync) and cached in memory, so marks keep working offline; files over 1 MB and binary files are skipped. Setting: *Show changes since the last sync in the editor* (on by default).
- **Who last changed this line.** A command (and a button in the change popover) that walks the file's last 30 versions on the device and shows *Last changed on … by … (commit)*, with the device from the commit's `Device:` line and a button to open that version. Works with end-to-end encryption.
- **Vault in a folder of the repository.** *Folder in the repository* (settings, and optional in the wizard's repository step) keeps the vault in a subfolder such as `vaults/personal/`, for monorepos or several vaults in one repository. Files outside that folder are never downloaded, changed or deleted; changing the folder starts a fresh comparison that deletes nothing. Setup links carry the folder.
- **Commit message upgrades.** New template variables `{{files}}` (changed paths, first 10 then "and N more"), `{{trigger}}` (manual, interval, startup, …) and `{{date:FORMAT}}` (moment.js formats such as `YYYY-MM-DD HH:mm`), a live preview under the template, an optional separate template for automatic syncs, and the command *Sync with a custom message…*.
- **Sync and close Obsidian** (desktop command): syncs, then closes Obsidian only when the sync succeeded. Closing a desktop window now also starts a last upload of pending edits (best effort: a closing window can't wait for it).
- **Excluded files greyed out** in the file explorer (with *Show sync status in the file explorer* on), with the tooltip *Not synced*. File menu: *Git: Exclude this file from sync* and *Git: Include in sync* (removes your pattern or adds a `!` re-include); command *Edit exclude patterns*.
- **Leave out notes with `sync: false`** in their properties: never uploaded from that device, and a copy already in the repository stays as it is. Setting *Respect sync: false in frontmatter* (on by default).
- **Status bar extras** (desktop, optional): time until the next scheduled sync and the branch name.
- **Events for other plugins:** `vault-sync-git:sync-start` and `vault-sync-git:sync-done` (with counts of uploaded, downloaded, deleted and conflicting files, and an error if any) on `app.workspace`. See the README.

**Improved**
- Restoring an older version over the current file (*Version history* → *Restore this version*) now moves the current contents to the trash first instead of overwriting them.
- Vaults in different folders of one repository each keep their own encryption marker, so one vault can be encrypted while another isn't; their history, timeline and large-file rules only cover their own folder.
- Changing *Folder in the repository* asks first, and warns when that folder already holds files; setup links show the folder.

**Fixed (review before release)**
- The backup mirror respects `sync: false` notes and never uploads them.
- *Sync and close* only closes when every part of the sync succeeded (main repository, shared folders, mirror); otherwise it lists what failed.
- The history sidebar only reloads when there is something new and it is visible; change markers reuse this device's text instead of downloading it again after a sync; *Free up space* never removes `sync: false` notes; Gitea renames show in history; Bitbucket history pages follow the server's own paging links; sync events never carry unredacted error details.

## 1.5.0 (2026-10-13)

**New**
- **Error messages in your language.** Sync, connection and download errors in notices and the status panel are now translated into all eight languages, with host-specific hints (sign-in expired, repository not found, rate limit, server or network trouble). The sync log and *Copy diagnostics* stay in English for bug reports.
- **Back up only keeps both.** In *Back up only* mode, when the repository also changed a file, its version is saved next to yours as a conflict copy before your version is uploaded, instead of surviving only in history. The backup mirror is unchanged.

**Improved**
- **Smarter rename detection.** Lines a note shares with the other notes in its folder (a template) no longer count when deciding whether a deleted note and a new note are the same note renamed, so notes from rich templates aren't paired by mistake.
- **Lighter scanning for big vaults.** Hidden files and `.gitignore` files inside folders are found through folder changes, full scans and a 30-minute check instead of listing every folder every few minutes; folders are listed four at a time.
- **Bitbucket download checks.** Each download is checked against the size in the repository listing (and the server's length header), so a cut-off download is retried instead of saved.
- **Steadier conflict dialog:** it keeps its height when switching between *Choose changes* and *Full diff*.
- **Clearer file menu:** the plugin's items are prefixed *Git:* (for example *Git: Version history*), so they don't mix with Obsidian Sync's *Open version history*.

## 1.4.0 (2026-10-13)

**New**
- **Resolve conflicts right in the note.** Every `<<<<<<<` / `=======` / `>>>>>>>` block gets **Keep this device**, **Keep repository** and **Keep both** buttons in the editor. The two sides are tinted and the marker lines show as small labels, so Markdown no longer turns them into headings or quotes.
- **Sign in with GitLab** on gitlab.com without a token (device flow; access renews automatically). Self-managed GitLab can use its own OAuth application (*GitLab application ID* in settings).
- **GitHub-friendly Markdown** for shared folders (optional): wikilinks become links, callouts become GitHub alerts, highlights become `<mark>` in the repository, while the vault keeps the exact Obsidian text.
- **Hidden files inside folders** (optional, e.g. `Notes/.assets/`), and **`.gitignore` files inside folders** apply to their folder, as in Git.

**Improved**
- **Choosing a repository after Sign in with GitHub:** the wizard shows the repositories the app can use first; *Add repositories on GitHub* is a secondary step, and the list refreshes by itself when you come back (newly added repositories are marked *New* and listed first). Settings also gained a **Choose** button next to *Repository* that lists your repositories on any host.
- Conflict copies are listed in the status panel even before sync is set up.

**Fixed**
- On Windows, a note renamed elsewhere to a name Windows can't store *and* edited here is kept with the edit instead of being skipped silently.
- Review before release: a shared folder or mirror on the same GitLab as a signed-in vault now uses the sign-in token correctly; sign-out, pasting a token or closing the sign-in dialog can't be undone by a renewal finishing later; a failed renewal no longer blocks later ones until restart; a `.gitignore` that can't be read keeps the previous rules (instead of none), and edits to `.gitignore` files inside folders apply on the next sync; nested settings folders (`.obsidian`), trash and `.git` are never synced as hidden files; a folder holding only hidden synced files is no longer treated as empty; the Windows rename check no longer blocks deletions in that folder on later syncs; the editor buttons don't rescan big notes on every keystroke.
- A setup link made on a device signed in with GitLab no longer offers to include the short-lived sign-in token (the new device signs in itself).
- **Full audit before release (about 40 fixes):**
  - Sync engine: a new note made from the same template as a deleted note (for example a daily note) is no longer mistaken for a rename that moves the other device's edits into it; after a force-push, files skipped in a sync are no longer trashed later; deleted binary or large-file-storage files are never downloaded just to check for renames; large-file-storage files over the size limit are skipped on download; a conflict whose text itself contains a `=======` line keeps both versions instead of marking it; replaced local content always goes to a recoverable trash, even with Obsidian's *permanently delete* setting; empty-folder cleanup can no longer race a download into the same folder; a folder that can't be listed is never removed.
  - Hosts: Bitbucket can no longer adopt another device's commit as its own during a large push; GitLab paging works behind proxies whose address differs; Gitea/Forgejo files over the server's blob limit download through the file API; very large Gitea trees report an error instead of a partial list; a GitHub branch moved backwards mid-sync is detected; Bitbucket never sends the token to another address; changing the API URL to a different server no longer carries a pasted token along; setup links with `.` or `..` as owner or repository are refused.
  - Settings and screens: settings changed on another device no longer make edits in an open settings tab silently not save; battery saver also skips sync on open and on leaving the app; the status-bar count updates as you edit; the paused icon is accurate and the pause row says until when; *Reset sync state* and *Restore this version* ask first; picks in the conflict dialog survive switching to the full diff; bigger conflict buttons on phones; the file size limit is 2000 MB on every host except GitHub without large file storage (100 MB); the conflict-strategy dropdown is no longer cut off; the branch picker has a proper title.
- Translations: proofreading pass over German, Spanish, French, Japanese, Korean and Portuguese.

**Removed**
- **Gitee and Azure DevOps hosts.** They couldn't be verified against real servers. Settings that use them pause sync with a notice until you choose another host (a backup mirror on them is turned off, a shared folder on them is skipped); your files are untouched.

**Development**
- Live test suite for every host (`tests/live/hosts.live.test.ts`; `VSG_LIVE_KIND`, `VSG_LIVE_TOKEN`, `VSG_LIVE_REPO`), working on a throwaway branch.
- The bundle may now also use the `@codemirror/*` packages Obsidian provides (for the editor buttons).

## 1.3.0 (2026-10-12)

**New**
- **Settings folder, part by part.** Appearance and themes, CSS snippets, hotkeys, core settings, which plugins are on, plugin code and plugin settings each have their own switch, and **Choose per plugin** sets single plugins to code and settings, code only, settings only, or this device only. Implemented as generated exclude patterns that run before yours, so your own patterns still win.
- **Add another device** with a QR code or setup link (status panel, settings, command palette). The link carries host, repository, branch and sync choices; a token can be included, encrypted with a one-time code that is never in the link. Opening a link shows what it changes and asks first. Uses the bundled `qrcode-generator` (MIT) for the QR code.
- **Warning about other sync tools** on the same vault (Obsidian Sync, Obsidian Git or a `.git` folder, Remotely Save, LiveSync, Fit and others, and iCloud/Dropbox/OneDrive/Google Drive folders on desktop), in the setup wizard and the status panel.
- **Respect the vault's `.gitignore`** (optional), and **sync hidden files and folders** at the top of the vault (optional, e.g. `.github/`, `.editorconfig`).
- **File-explorer badges:** a dot on files edited since the last sync and a warning on conflict copies.
- **Sync current file now** (command) and **Sync when opening a note** (optional, at most every 30 s).
- **Notifications:** new "When files changed" level, and a new default, *Automatic*, that shows changes on phones (no status bar) and only errors on desktop. Saved choices are kept.
- **Simpler settings:** connection and sync behaviour stay open; the other sections are folded.

**Also new (from researching 29 other Git and sync plugins)**
- **Two more hosts (beta): Azure DevOps** (atomic pushes) **and Gitee** (one commit per file, as its API requires).
- **Backup mirror:** every sync also uploads the vault to a second repository on any host (push only; encrypted when the vault is).
- **Conflicts as pull requests** for shared folders: this device's version goes to a branch with a PR/MR instead of a conflict copy (falls back to a copy if the PR can't be opened).
- **Shared folder → folder inside a repository** (for example `Work/` ↔ `repo/docs/`).
- **Install plugin code from official releases** instead of syncing it: versions sync, each device installs that exact version from the plugin's GitHub release (community directory only, after confirming).
- **Make the repository match this device:** one forward commit, the opposite of reset.
- **Branch picker** with "create a branch"; **.gitattributes LFS rules** (`git lfs track`) honoured; **empty folders** kept across devices.
- **Pause automatic sync** (an hour or until resumed), **battery saver** per device, and a **"changes on the host" dot** on the ribbon and status bar.
- **Open / copy a note's link or history on the host**, **exclude a folder** and **share a folder** from the file menu.
- **Copy diagnostics** with tokens hidden; **commit author** name and email; **plugin-version mismatch** warning between devices; **names Windows can't store** listed (and skipped on Windows); **filters and search** in the review list.

**Fixed (full audit before release: settings, commands, sync engine, host clients)**
- Sync engine: conflict copies in the settings folder or hidden files no longer bounce between devices; partial syncs (current file, review, push mode, delete-guard "skip") no longer hide remote changes from the next sync; a file moved out of a device's folder scope stays in the repository (remembered, not just for one sync); a case-only rename on another device is applied as a rename (never strands or overwrites a file); names that differ only in Unicode form no longer become duplicates; large numbers in JSON files are never rounded by a structured merge; line-ending-only changes no longer show as pending; encryption can't change under a running sync.
- Host clients: Gitea history comparison works when the server returns fewer items per page; GitLab now reports file sizes (so size limits apply), remembered on the device; Bitbucket keeps executable bits and API-token LFS access; GitHub Enterprise Cloud (ghe.com) addresses; history and tags beyond the first page; GitHub's secondary rate limit is waited out once; no extra wait after the last network retry.
- Settings: Obsidian 1.13+ draws the settings from definitions (folded sections are sub-pages); fields save when you leave them (also when settings close), numbers are validated and shown as stored, the file size cap follows large file storage, API addresses must use https, the periodic sync interval is limited to 1–1440 minutes.
- Safety: a shared folder never sends the main token to another host and only saves its own token once it works; tokens can't be re-bound to another host; history and timeline ask to unlock an encrypted repository first; "Delete copy" asks first; status panel actions can't run twice and show errors; "Make this device match" reports failures; a queued sync with choices is never replaced.
- SQLite side files (`-wal`, `-shm`, `-journal`) are never synced.
- Wizard: no stray buttons after fast navigation, API address field for every host, owner restored when creating a repository fails.
- Accessibility: labels for review checkboxes; history, timeline and diff rows work with the keyboard.
- Other sync tools: Obsidian Sync is only reported when it is actually connected (its core plugin is on by default).

**Security**
- A pasted token is now bound to the host and API URL it was entered for. Switching hosts, a changed API URL in a synced `data.json`, or a setup link can no longer send it to another server; enter a token for the new host instead. (Before, switching hosts in settings reused the previous host's token.)

## 1.2.0 (2026-10-12)

**New**
- **Sign in with GitHub.** No token to create: approve a short code on github.com and pick the repositories the *Vault Sync for Git* GitHub App may use (Contents only). Access renews automatically (8-hour tokens, refreshed before expiry and once after a 401, one refresh at a time because GitHub rotates refresh tokens). No client secret, no server. GitHub Enterprise can use its own app. Tokens remain available for every host.
- **Six more languages:** German, Spanish, French, Japanese, Korean and Portuguese (Brazil), alongside English and Simplified Chinese. Tests check every catalog for every key and placeholder.
- **Resolve conflict copies** from the status panel: pick change by change, the result goes into the note and the copy to the trash.
- **Token expiry warning** for pasted GitHub tokens (status panel two weeks ahead, a notice in the last week).
- **Exclude patterns:** `!pattern` re-includes (the last matching pattern wins), with `\!` and `\#` escapes. Brackets stay literal, so folder names like `Team [Acme]` keep matching.
- **Preview sync (dry run)** is now a true preview, without checkboxes or a sync button.

**Fixed (from a full code audit)**
- Downloads are checked against their git hash, so a truncated or empty response (Gitea's 10 MB API limit, a proxy) is refused instead of written over the file.
- Two conflicts on the same note within a minute no longer overwrite the first conflict copy.
- Conflict and merge results re-check that the note wasn't edited during the download or the conflict dialog before writing.
- A branch moved back on purpose (undo + force-push) no longer blocks syncing forever: after retries it is compared from scratch, without deleting anything.
- Large-file (LFS) objects respect this device's download limit; the listing only shows the pointer's size, so phones could download huge files.
- Deleting or renaming a big file on a device with a download limit now reaches the repository instead of being mistaken for "available on demand".
- Bitbucket: change listings use a plain two-commit diff (`topic=false`), fixing timeline and restore listings when the cache is ahead.
- Unloading the plugin (update, disable) stops a running sync at the next safe point, so a reloaded copy never syncs alongside it.
- A running sync keeps using the repository it started with, even if settings change meanwhile.
- The setup wizard's first sync waits for an automatic sync already running, so its own choice runs and is reported.
- Progress messages are translated and name the actual host; the status panel no longer shows the GitHub API budget for other hosts and has a clean empty state before setup; the Compare dialog names the configured host.
- Docs: corrected setting names, documented GitLab's missing file sizes and Gitea's blob limit, and the testing status of beta hosts.

## 1.1.1 (2026-10-12)

- Fix the Obsidian Community scorecard: `package-lock.json` is back in sync with `package.json` (the `obsidian` type package is pinned instead of `latest`), so `npm ci` succeeds and source review and build verification can run.
- Dev-only `moment` (pulled in by the lint plugin) overridden to a patched version: `npm audit` reports 0 vulnerabilities.
- The release workflow uses plain `npm ci`, so a stale lockfile fails CI instead of the directory scan.
- Added `CONTRIBUTING.md`.
- README: corrected an outdated Git LFS note under Limits.

## 1.1.0 (2026-10-12)

- **Bitbucket Cloud** support (beta): API 2.0, multi-file commits pinned to the expected parent, and a hash index computed and cached on the device (Bitbucket exposes no blob hashes) that only re-fetches changed paths.
- **Attachments on demand:** files above a device's download limit are listed instead of downloaded, with a browse-and-download dialog, a command, a status panel section and a Download button in reading view. Downloaded files stay in sync, and "Free up space" leaves them alone.
- **Rename + edit detection:** a content-similarity pass pairs renamed-and-edited files. Edits from the other device are merged under the new name, both ways.
- **Complete translations:** all UI strings moved to `src/locales` (English, Simplified Chinese), with a completeness test.
- **Settings search** on Obsidian 1.13+ through `getSettingDefinitions()`; the settings tab is now data-driven.
- Fix: changing a device's scope (folders, limits, on-demand list) now forces a full comparison instead of waiting for a remote change.
- 103 unit/e2e tests.

## 1.0.0 (2026-10-12) First public release

**Renamed to Vault Sync for Git** (plugin id `vault-sync-git`). It syncs with GitHub, GitLab or Gitea / Forgejo / Codeberg, and the interface names the host you use.

Full audit (independent code review plus Obsidian's official lint rules), with these fixes:

- **Critical:** a shared folder now matches only its top-level folder. A nested folder with the same name (e.g. `Projects/Work/`) could previously leak to the shared repository. The folder mapping also refuses any path outside its folder.
- **High:** a missing or renamed branch, or lost access, now stops the sync instead of being read as an empty repository, which could have deleted local files.
- **High:** "Free up space" also forgets the baseline, so a freed file can never later be read as deleted locally.
- **High:** files edited while a sync is running are never overwritten or deleted; they sync next time.
- **High:** GitLab commits lock each file (`last_commit_id`). Concurrent edits from two devices are merged instead of overwritten. Real API errors are no longer mistaken for "another device pushed" (GitHub, Gitea, GitLab).
- Gitea: deep ancestry walk, so devices that were offline for a long time don't trigger mass conflict copies.
- Sync state is stamped with a device id and written atomically. State copied in by iCloud or another tool is ignored.
- "Repository wins" conflict choices move the local version to the trash before replacing it.
- Settings are snapshotted per sync; owner, repository and branch apply when you leave the field.
- Maintenance actions are blocked while a sync runs. Phones default to a 25 MB download limit. Commits reuse the known file list (much faster on GitLab and Gitea). Unicode-normalized case checks.
- Obsidian compliance: zero errors under `eslint-plugin-obsidianmd`; no browser storage (Obsidian's vault-scoped storage and SecretStorage); `getLanguage()`; `fileManager.trashFile()`; no regex lookbehind (iOS < 16.4); no `confirm()`; popout-safe timers; typed API responses; sentence-case UI; minAppVersion 1.11.4.
- LICENSE (MIT); README disclosures for network use, accounts and privacy; release workflow checks the tag against the manifest, runs lint and tests, and publishes build provenance attestations.

## 0.5.0 (2026-10-12) "Grows with you"

- Shared folders: map a vault folder to its own repository (any supported host, optional own token); the main repository excludes it; status shown in the panel.
- Git LFS for large files (GitHub, GitLab, Gitea) via the batch API. Pointers are always resolved; enabling it converts existing big files without conflicts (codec fingerprint invalidates cached hashes).
- i18n framework following Obsidian's language; English and Simplified Chinese for commands, status panel and notices. Host-neutral wording.
- 90 unit/e2e tests.

## 0.4.0 (2026-10-12) "Unique"

- End-to-end encryption: AES-256-GCM content, encrypted file names, PBKDF2-SHA256 (600k) key from a passphrase, verified via a marker file. Deterministic nonces keep change and rename detection working. Encrypted repos refuse devices without the key or with a different key. "Remove unencrypted copies" for migrating repos.
- New host architecture: the engine talks to a generic interface; GitHub (Git Data API), Gitea/Forgejo (ChangeFiles API) and GitLab (Commits API) are implemented. GitLab and Gitea are beta.
- Transform layer (codec) between vault and repository: a basis for encryption, folder mapping and LFS.
- Tokens in Obsidian SecretStorage (with migration); prefilled fine-grained token link; removed the OAuth App prototype (see docs/AUTH.md for the planned GitHub App sign-in).
- Tests: 86 unit/e2e (including fake GitLab and Gitea servers) and 13 live GitHub (including encrypted sync).

## 0.3.0 (2026-10-12) "Correctness"

- Rename and move detection: a rename on another device is applied as a rename here (no re-download; tabs and bookmarks follow). Renamed here + edited elsewhere, or the reverse, keeps the edit under the new name instead of creating a duplicate. Folder renames no longer trip the delete guard. Commit messages say "N renamed".
- Structure-aware merge: `.canvas` and JSON merged by node id and key (text fields line by line); Markdown frontmatter merged per key, with tags and aliases merged as sets; body via diff3. Unsafe cases fall back to keep-both.
- Per-device scope (stored on the device, not synced): only-these-folders, extra excludes, a download size limit, and "Free up space" (removes local copies only when identical to GitHub).
- Setup wizard: Sign in with GitHub (OAuth device flow, needs a client ID) or a token with guided links; searchable repo picker or create a private repo; "upload / download / merge" choice for the first sync, with live progress.
- Progress reporting for long syncs.

## 0.2.0 (2026-10-12) "Trust & visibility"

- Visual diff viewer: split on desktop, unified on mobile. Used in review, history, conflicts and "Compare with GitHub".
- Change-by-change conflict resolution in the "Ask me" dialog.
- Sync status panel: state, plain-language errors with fixes, pending local and remote changes, conflict copies, skipped files, device activity, API budget, schedule, tools.
- Review before sync, with per-file checkboxes (deferred files are left alone) and an optional "review before manual sync".
- Timeline: browse commits and snapshots and the files at any point; restore the whole vault or one folder as a forward commit.
- "Make this device match GitHub" (old versions go to the trash first).
- Incremental scanning: event-flagged paths are re-hashed; the config dir is walked at most every 5 minutes; a periodic full rescan; the UI is never blocked.
- Line-ending-only changes are ignored (option).
- `Device:` commit trailer; a pending-changes badge in the status bar; status bar click opens the panel.
- Tests: 45 unit and e2e, 11 live GitHub. Verified in Obsidian 1.14.4 desktop.

## 0.1.1 (2026-10-12)

- Fix: stale HTTP cache could make remote files look deleted. Added no-cache headers and a stale-head guard (compare API).
- Live GitHub test suite; settings polish.

## 0.1.0 (2026-10-12)

- First version: three-way sync over the GitHub Git Data API, diff3 merge, keep-both, delete guard, snapshots, history and restore, three modes.
