# How a file reaches this repository

**One route only: `node /workspace/deploy.js "message" [files...]`**

It writes the real bytes into GitHub through the API (blob, then tree, then commit, then the
`main` ref) and finishes by reading the published site back. Nothing else may write here.

## The rule that came out of 24 Dec 2026

The local git commit path zeroed files twice in one day: `Code.gs` in the morning, then all
eighteen HTML pages. The pages were committed as blocks of NUL bytes of the same length, so
the repository looked unchanged, the site answered 200, and the app was blank on her phone
while `wasl-build.js` still reported the right build.

**A commit path that can produce NUL bytes is never trusted again.** If a file on disk is
right and the repository holds zeros, the writing path is at fault, not the file.

## What the script does, in order

1. Compares each file with what it published last time (`.deploy-state.json`).
2. Uploads the changed files as blobs and reads every blob back: if GitHub stored different
   bytes, it stops and commits nothing.
3. Makes one commit on top of the current `main` and moves the ref.
4. Waits for Pages, then runs the guard below. If the guard fails, the run is not done.

## The guard

`node /workspace/deploy.js --check`

It fetches every page and every script from the published site with a cache-buster and fails
if a page is missing its markup or any file contains a NUL byte. Run it after any publish, and
run it on its own whenever something looks wrong: it is the cheapest proof that what she opens
is the file that was written.

## What is still not this script's job

- The Apps Script bridge is deployed in the browser (paste the model, Save, Deploy, New
  version) and is proven by `?action=ping` answering the new `VERSION`. A repository commit
  never changes the bridge.
- After a publish, the build mark in `wasl-build.js` is the one thing to read on the live site:
  `curl -s .../wasl-build.js` and the last line of the page both show it.
