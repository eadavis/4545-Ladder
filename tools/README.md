# tools/ - the build kit

The repo's JS files (`shared.js`, `ladder.js`, ...) and `style.css` are the source of truth.
This folder holds what is needed to turn them into the single-file Claude Artifact and the Ladder Code Guide,
and to test them. Nothing here is served by GitHub Pages.

## One command

    python3 tools/run.py              # build, check, regenerate the guide, run all tests
    python3 tools/run.py --no-tests   # same without the browser tests

It builds in a throwaway `tools/work/` folder and leaves the results in `tools/out/`:
`chess-ladder.html` (the artifact) and `guide.html` (the Ladder Code Guide). It also refreshes
`code-guide.html` in the work copy of the site. Delete `tools/work/` and `tools/out/` any time.

## What is here

| File | Purpose |
| --- | --- |
| `run.py` | Runs everything below in order. |
| `build.py` | Assembles the artifact (one inline script plus the CSS) and the site pages. |
| `artifact-frame.html` | The artifact's HTML frame; `/*@@CODE@@*/` marks where the script goes. |
| `platform-artifact.js` | Artifact-only platform code (the site uses `platform-site.js` in the repo root). |
| `site.template.html` | Template for `index.html`, `profile.html`, `moderator.html`. |
| `version.json` | The Claude artifact version this code is published as. It is stamped into the artifact's code, the site pages, `README.md` and the Code Guide. Set it to the last published version + 1 before building. |
| `buildmap.json` | Which files each page loads, in order. |
| `sync_css.py` | Copies `style.css` into the artifact between the BEGIN/END markers. |
| `depcheck.py` | Checks each page loads every function it uses (expects `missing 0`). |
| `mkguide.py`, `guidelib.py` | Generate the Ladder Code Guide. |
| `tests/suite.js` | 314 checks run in a browser against the artifact and the site code. |
| `tests/smoke8.js` | Multi-page test with a fake Firebase. |

The tests need Node with Playwright (and Chromium); Claude's sessions have it. Without it, use `--no-tests`.

## Updating the artifact from GitHub changes

Give Claude the whole repo (this folder included). Claude copies the changed files over the session's copy,
runs `tools/run.py`, and publishes `tools/out/chess-ladder.html` to the artifact. No GitHub connection is needed.
Keep `tools/platform-artifact.js` and `tools/artifact-frame.html` in step if the artifact's platform code changes.
