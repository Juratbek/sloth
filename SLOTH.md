# Sloth

Sloth is an **unofficial fork** of [T3 Code](https://github.com/pingdotgg/t3code). It is not affiliated
with, endorsed by, or maintained by T3 Tools, Inc. Everything T3 Code does, Sloth does; on top of it,
Sloth works a GitHub Projects board by itself.

## What Sloth adds

- **A flow per project.** Settings → Projects → a project → **Flow**: pick the GitHub project whose cards
  of this repository Sloth works. The board's Status columns become the steps of a map; a step is run by
  an agent session, and each line leaving it is an outcome the session ends with. Each flow is paused and
  resumed on its own, and starts paused.
- **Settings → Limits.** How many cards are worked at once, how often a card may come back to the same
  step, and how often the boards are checked.
- **Its own name and data.** Sloth keeps its data in `~/.slothcode`, apart from an installed T3 Code.

Sloth needs Git and the GitHub CLI (`gh`), signed in, to read and move the cards.

## Where Sloth's code lives

Sloth's code sits in folders of its own, so that merging T3 Code's updates touches as little as possible:

- `apps/desktop/src/sloth/` — the watcher that works the boards (`engine/`), and its bridge to the settings.
- `apps/web/src/sloth/` — the Flow section and the Limits page.
- `scripts/lib/sloth-name.ts` — replaces T3 Code's name with Sloth's while the app is built.
- `.github/workflows/sloth-release.yml` — builds and publishes the Windows installer.

T3 Code's own files are changed in a few marked places only (search for `Sloth:`): where the watcher is
started, where the settings pages are listed, and where the app's name, id and data folders are set.

## Taking T3 Code's updates

`main` is a T3 Code release with Sloth's commits on top. To move to a newer release:

```sh
git remote add upstream https://github.com/pingdotgg/t3code.git   # once
git fetch upstream tag v0.1.14
git merge v0.1.14
```

Then resolve what conflicts in the marked places, set the new T3 Code version in
`apps/desktop/src/sloth/t3Version.json`, build, and release.

## Releasing

Run the **Sloth release** workflow (Actions → Sloth release → Run workflow), or push a tag named
`sloth-…`. It builds the Windows installer and publishes it under Releases.

Each release gets the next version by itself: T3 Code 0.1.13 gives Sloth 0.1.1301, 0.1.1302, and so on.
Installed copies find a release with a higher version, download it, and offer it on the update button
at the bottom of the sidebar, as T3 Code does. Installers are not signed.
