# Releases and signing

The studio ships only as the desktop app; `package.json` is `private`, so it can't be published to npm. EDSX Kit is the npm package (`edsx-kit`), and the app bundles it.

## Desktop installers

`.github/workflows/desktop.yml` runs on every release, on `v*` tags and on a pull request that can change packaging (`build/`, `package.json`, `pnpm-lock.yaml` or the workflow). A change to `src/` alone is covered by CI's tests:

1. It builds the app with electron-builder on `macos-latest` (`.dmg`, Apple Silicon and Intel). A run that isn't a release, such as a pull request, also builds the `.exe` installer on `windows-latest`, so Windows can come back.
2. It starts the packaged app in smoke mode (`STUDIO_SMOKE`). The check passes only if the server answers, the bundled `eds` runs `draft list`, a saved token can be read back, the CHANGELOG is in the app and, on macOS, the app keeps its Dock icon. On a signed macOS build it runs next to a keychain entry left by an unsigned version, so a keychain question fails the build.
3. The installers are kept as workflow artifacts.
4. On a `v*` tag they are attached to a **draft** GitHub release.

The installer names carry no version (`EDSX-Studio-mac-arm64.dmg`, `…-mac-x64.dmg`), so a download link to `https://github.com/piotrgodycki/edsx-studio/releases/latest/download/<name>` always gives the newest published release (drafts and pre-releases don't count). The studio's site and the EDSX Kit site use these links. A release also holds the Mac installers under the names from before the rename (`AEM-EDS-Studio-…`), because unsigned versions of the app (0.4.10 and older) and links elsewhere ask for those.

To release, use **Actions → Release → Run workflow**, choose `patch`, `minor` or `major`, and run it. One run does everything:

1. It raises the version in `package.json`, moves the CHANGELOG's *Unreleased* section under `[x.y.z] - <date>` with its compare links (`scripts/changelog-release.mjs`), and lands that on `main`. `main` takes changes only through pull requests, so the workflow opens the PR *Release vx.y.z* and merges it itself; none needs an approval.
2. It calls the Desktop workflow on that commit: the installers are built and smoke-tested on macOS.
3. It publishes the release `vx.y.z`, which creates the tag. The notes are the CHANGELOG section, and the macOS installers and updater files are attached. Windows is not released for now (STUDIO-387). Installed apps update to it. To check a release before it goes out, tick *Keep the release as a draft* and publish it by hand.

One repository setting is needed once: **Settings → Actions → General → Workflow permissions → Allow GitHub Actions to create and approve pull requests**. Without it the run stops at step 1 and says so.

*Unreleased* has to hold something; the run stops if there's nothing to release. The Desktop workflow still runs on its own: *Run workflow* with a version already in `package.json`, or a pushed `v*` tag, makes a draft release. Pull requests only build.

## Names that stay

The studio was AEM EDS Studio before it became EDSX Studio (STUDIO-590). An update from the old name keeps a person's projects and sign-ins only because these did not change with it: the bundle id `com.piotrgodycki.aemedsstudio`, `name` in `package.json` (Electron names the app's data folder after it), the name the app gives itself for the keychain (`makeOwnKeychainKey` in `src/desktop/main.ts`), the folder `~/.aem-eds-studio` and the AEM connection `aem-eds-studio`. An exported project file says `aem-eds-studio/project` as before. Someone who installs from the `.dmg` instead of updating has both apps in Applications, sharing the same data, and can delete AEM EDS Studio.

The repository was `piotrgodycki/aem-eds-studio` before STUDIO-592. Apps up to 0.4.15 look for updates under that name and follow GitHub's redirect, so never create another repository with it.

## In-app updates

Publishing the release is what installed apps update to. With the installers, the workflow attaches what `electron-updater` reads: `latest-mac.yml`, the `.zip` builds and the blockmaps for partial downloads. The app (`src/desktop/updates.ts`) checks the latest published release (drafts and pre-releases don't count) 10 seconds after start and every 4 hours. It downloads in the background, then a note in the side menu says the version is out, with *Restart now* and *What's new* (the GitHub release). Closed, the note leaves a *Restart to update* button until the next start. The restart asks first when an agent is working, since it stops the work; an update it has downloaded also installs when the app quits.

After the update another note there tells what is new (`src/server/whats-new.ts`, `WhatsNew.tsx`). It reads the `CHANGELOG.md` the app ships with, so write each entry for the person who uses the studio: up to its first colon or full stop it is the title in the list, the rest are the details. The first three under *Added* are the ones on the note, so the most important go on top. `seenVersion` in `settings.json` is the version whose news was read, and a first install starts with its own.

- **Windows** can update in place, signed or not, but finds nothing while releases carry no `latest.yml`. An installed app stays on its version and shows no error.
- **macOS** updates in place only when the build is signed with a Developer ID: Squirrel.Mac refuses to install anything else. The workflow marks a signed build (`studioSigned` in the packaged `package.json`); an unsigned one shows *Download* instead, which opens the new `.dmg`.
- The repository is public, so the updater needs no token.
- Apps from before 0.3.0 have no updater: install the latest version once by hand.

## Signing

macOS builds are signed with a Developer ID and notarised by Apple. Windows builds are unsigned.

Signing depends on these repository secrets (*Settings → Secrets and variables → Actions*). Without the macOS ones the build still works, ad-hoc signed:

| Secret | What |
|---|---|
| `MAC_CSC_LINK`, `MAC_CSC_KEY_PASSWORD` | "Developer ID Application" certificate as a base64 `.p12`, and its password (Apple Developer Program) |
| `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID` | notarisation, so macOS opens the app without a warning |
| `WIN_CSC_LINK`, `WIN_CSC_KEY_PASSWORD` | Windows code-signing certificate (`.pfx`, base64), and its password |

The certificates never go into the repository.

If notarisation fails with *403, a required agreement is missing or has expired*, the Account Holder has to accept the current agreement at [developer.apple.com/account](https://developer.apple.com/account). Then re-run the failed job.

To check signing without a release, run **Actions → Desktop → Run workflow** with the version left empty, and look for `notarization successful` in the macOS job's log.

## GitHub sign-in

*Connect GitHub* uses the GitHub App **EDSX Studio** (Client ID `Iv23liUxSiQhb4ma5CnD`, public, in `BUILT_IN_CLIENT_ID` in `src/server/github-auth.ts`; the install page is `github.com/apps/edsx-studio`. GitHub makes that address from the app's name, so change `APP_SLUG` there when the app is renamed). A GitHub App, unlike an OAuth App, reaches only the repositories the user installs it on.

Its settings (github.com → Settings → Developer settings → GitHub Apps): **Device Flow** on, **Expire user authorization tokens** on, no callback URL, webhook off, no events. Repository permissions: Contents and Pull requests read and write, Issues read, Metadata read; nothing for organisations or the account. Installable on any account. There is no client secret and no private key: the device flow, and refreshing its tokens, need neither. Without a keychain (the browser mode), the developer sets `GITHUB_TOKEN`; `STUDIO_GITHUB_CLIENT_ID` overrides the Client ID for testing.
