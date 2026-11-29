# Remote projects plan

Status: plan only, nothing built yet. Written on 2026-11-29.

## The problem

Rubyscope reads a project from the local disk. Often the code is on another
machine: an agent works in a checkout on a home server, and the laptop that
shows the agent's chat does not have that repo at all. Private repos cannot be
cloned from GitHub on every machine, and a copy goes out of date.

A click on a link to `/home/<user>/git/shop/app/models/order.rb:40` on the
machine `devbox` must open Rubyscope on the laptop, at that line, with every
click (go to definition, usages, gems) working as it does for a local project.

## The idea in one paragraph

A small headless Rubyscope server runs on the machine that has the code. It
builds and keeps the index there, reads the files there, and finds the gems
there. The window on the laptop starts the server through `ssh` and talks to it
over the ssh connection (stdin and stdout). Nothing listens on a network port.
The laptop never holds a copy of the project. This is how editors with a
"remote over ssh" mode work.

## Decisions

| Topic | Decision |
|---|---|
| Server | A `serve` command in `rubyscope-cli`. It has no window and no GUI libraries. |
| Transport | `ssh -T <host> rubyscope-cli serve --stdio --root <folder>`. ssh does the login. No open port. |
| Machines | A list of remote machines in `~/.config/rubyscope/remotes.toml`. Rubyscope talks only to these. |
| Install | Always build on the remote machine, from its own clone of this repo. |
| First step | Files and clicks: open, definition, usages, search, outline, hover, live refresh. |
| Second step | Git: blame, diff mode, branches, pull, switch. Open in editor over ssh. |
| Local projects | Go through the same project interface, in the same process, with no ssh and no encoding. |
| Platforms | Linux and macOS servers. Each machine builds its own. |

## Architecture

```
laptop                                   devbox
┌──────────────────────────┐   ssh      ┌───────────────────────────┐
│ rubyscope (window)       │  stdin/    │ rubyscope-cli serve       │
│  App ── Project trait    │  stdout    │  Handler                  │
│          ├ LocalProject  │ ◄────────► │   ├ Index (rubyscope-index)│
│          └ RemoteProject │  JSON      │   ├ watcher (notify)      │
│ syntect highlighting     │  lines     │   ├ file reads            │
│ local state (session…)   │            │   └ git (step 2)          │
└──────────────────────────┘            └───────────────────────────┘
```

- A new library crate, `rubyscope-serve`, holds the `Handler`: it owns one
  project's index, its watcher and (in step 2) its git calls, and answers
  requests. The app's indexing code in `worker.rs` (build, cache, watch) moves
  here, so the app and the server share it.
- `rubyscope-cli serve --stdio` wraps a `Handler` in a loop that reads requests
  from stdin and writes replies and events to stdout.
- The app talks to a `Project` trait. `LocalProject` calls a `Handler` in the
  same process. `RemoteProject` sends the same requests over ssh. So local
  projects test the same code path every day.
- Highlighting (syntect) stays in the app. The server sends plain text.
- Local app state (session, recent files, diff state, keys, theme, fonts) stays
  on the laptop. Its keys gain the host name, so `devbox:/srv/git/shop` and a
  local `shop` do not share a session.

### What the app does today, and where it changes

A survey of the app found these places. Each one moves behind `Project`.

| Today | Where | Change |
|---|---|---|
| Index built, loaded, saved, rebuilt | `worker.rs` `build` | Moves to the `Handler`. The app gets an "index ready" event with stats and the file list. |
| File watcher | `worker.rs` `watch` | Moves to the `Handler`. The app gets a "files changed" event with the paths. |
| File list for the tree and picker | `discover::list_all_files` in `open_project` | Comes with "index ready". |
| Open a tab, reload a changed tab | `app.rs` `open_path`, `handle_messages` | `read_file(path)` request. |
| About 45 index queries | `app.rs` | Requests. Replies carry paths and lines, not `FileId`s. |
| `index.files[id].path`, `raw.line_of` read directly | about 9 places in `app.rs` | Replaced by fields in the replies. |
| Clickable spans, asked every frame | `clickable_at` through `view.rs` | Sent once per file, with the file text. See below. |
| Hover, asked when the mouse moves | `frame_ui` | Async request with a small cache. |
| Git commands | `git.rs`, `diff.rs`, `external.rs` | Step 2: requests to the `Handler`. |

`view.rs` needs no change: it only draws an open file and its clickable spans.

### Clicks that are asked every frame

Today the code view asks the index "is this spot clickable?" on every frame,
and the context menu asks "what is related here?" every frame while it is open.
A round trip per frame does not work over a network. So:

- `open_file` returns the file text **and** every clickable span in it, in one
  reply. The view then works with no further requests while you move the mouse.
- Hover, definition, usages, related and similar answers are async. The app
  sends the request, keeps drawing, and shows the answer when it arrives. A
  small cache keyed by (file, offset, file version) stops repeat requests.
- For a local project the same async path answers in the same frame, so
  nothing feels different.

### File references in the protocol

The index uses `FileId` (a number valid only inside one index) and byte spans.
The protocol uses a `FileRef` instead:

- `path`: the absolute path on the server.
- `display`: what the window shows, as `display_path` makes it today (for
  example `app/models/order.rb` or `activerecord-8.0.1/lib/…`).
- Lines and columns are sent next to byte spans, so the app never needs the
  server's file to turn an offset into a line.

The query result types in `rubyscope-index` (`Symbol`, `Usage`, `OutlineItem`,
`Hover`, `SearchHit`, `SymbolEntry`, `Hierarchy`, `Target`, `Resolution`,
`Loc`, `Confidence`) get `Serialize` and `Deserialize`, and the protocol wraps
the ones that hold a `FileId`.

### The protocol

- One JSON object per line, both ways. `serde_json` is already a dependency,
  and JSON lines are easy to read in a log. If file text makes this slow, the
  encoding can change to postcard later without changing the messages.
- The first message is a handshake: protocol version, Rubyscope version, the
  server's host name, the project root it found. A version mismatch stops the
  connection and the window says which command updates the server.
- Requests carry an `id`. Replies carry the same `id`. Replies can come in any
  order.
- The server also sends events with no `id`: `indexing`, `indexed {stats,
  files}`, `changed {paths}`, `error {message}`.
- Messages in the first step:
  - `open_project {root}` → `indexed` event when ready
  - `read_file {path}` → `{text, version, clickables}`
  - `definition`, `declaration`, `usages`, `related`, `hover`, `breadcrumb`,
    `outline`, `hierarchy`, `search`, `symbols`, `const_targets`,
    `view_actions`, each with `{path, offset}` or the same inputs as today.
  - `shutdown`

### Rules for files the server reads

A link and a request come from data, so the server limits what it reads:

- It reads only files that are in its index: the project and the gems the
  project uses. Anything else gets "not a project file". This stops a request
  from reading `~/.ssh` or other files on the remote machine.
- It never runs anything from a request. The only commands it runs are its own:
  `ruby` to find the gem paths (as today), and in step 2 fixed `git` commands.
- The root comes from the command line, and the server checks that it is a
  folder with `.git` or a `Gemfile`, as `main.rs` does today.

## Remote machines

`~/.config/rubyscope/remotes.toml` on the laptop:

```toml
[[remote]]
name = "devbox"          # the name in links and in the window title
ssh = "user@devbox"      # what to pass to ssh; default: the name
```

- Rubyscope connects only to machines in this file. A link with any other
  `host=` is refused with a desktop notice that says which file to edit.
- A link whose `host=` is this machine's own name is treated as local.
- ssh runs with `-T -o BatchMode=yes`, so it never stops to ask for a password.
  Keys and `~/.ssh/config` work as they do for any ssh command.

### Install on a remote machine

The server is always built on the machine that runs it, from its own clone:

```
rubyscope-cli remote install devbox
```

It runs over ssh, on the remote machine:

1. Clone this repo into `~/git/rubyscope` if it is not there, else
   `git pull --ff-only`.
2. `bin/install-server`: `cargo build --release -p rubyscope-cli` and copy the
   binary to `~/.local/bin/rubyscope-cli`. No GUI libraries are needed.
3. Print the version, so the laptop can compare it with its own.

`rubyscope-cli remote check devbox` tells whether ssh works, whether the server
is installed, and whether its version matches. The window runs the same check
before it connects and shows the fix when it fails.

Each machine needs Rust, clang (for the Prism parser) and git. Ruby is needed
for gem paths, as it is today.

## Links

A link gains an optional `host=`:

```
rubyscope://open?host=devbox&file=/srv/git/shop/app/models/order.rb&repo=shop&path=app/models/order.rb&line=40
```

The laptop picks the first of these that works:

1. `file=` exists on this machine: open it locally (today's rule).
2. `host=` is a known remote: connect to it and open `file=` there.
3. `repo=` exists in `~/git` here: open it locally (today's fallback).
4. Else refuse, and say what was tried.

Order 1 before 2 means a laptop that has the same checkout uses it, with no
network. The window that is already open for that project gets the file, as
today. The socket name of a window includes the host, so a remote project and
a local copy of it are two different windows.

### The bb plugin

The plugin in `integrations/bb-plugin-rubyscope` adds `host=` from the thread's
machine: the environment's `hostId` gives the bb machine, and its name is the
`host=`. The bb machine name and the name in `remotes.toml` must match, or the
remote entry sets `ssh` to the real ssh target.

## What happens when the connection drops

- The open tabs stay readable. A banner says "Lost the connection to devbox.
  Trying again." and the app reconnects with a growing wait (1 s up to 30 s).
- Clicks that need the server show "not connected" instead of hanging.
- After a reconnect the server loads its saved index from its own cache, so it
  is ready in about a second for an unchanged project.

## Steps

Step 1, files and clicks:

1. **Serializable results.** `Serialize` and `Deserialize` on the query
   result types. `FileRef` with path, display and lines. Tests that every
   reply type round-trips through JSON.
2. **The `rubyscope-serve` crate.** Move build, cache and watch out of
   `worker.rs` into a `Handler`. Add `rubyscope-cli serve --stdio`. Tests drive
   a `Handler` over in-memory pipes on a made-up project: open it, read a file,
   ask for a definition, change a file, get the `changed` event.
3. **`Project` in the app, local only.** Put every index call, file read and
   build behind `Project` with `LocalProject`. Clickable spans come per file.
   Hover and the other answers become async with a cache. No visible change:
   all window tests must pass unchanged. This is the largest step.
4. **`RemoteProject`.** ssh transport, handshake, version check, reconnect,
   the banner. Tests use a fake ssh: the ssh command is set from a test to run
   `rubyscope-cli serve --stdio` directly, so `bin/ci` needs no ssh.
5. **Remote machines and install.** `remotes.toml`, `rubyscope-cli remote
   install|check`, `bin/install-server`, and "Open remote project…" in the
   project picker, which lists folders under `~/git` on a remote machine.
6. **Links with `host=`,** the four-step order above, and `host=` in the bb
   plugin.
7. **Try it** on a large Rails app on a home server from a laptop, and write
   the numbers in the Status section: first index, open from cache, open a
   file, Ctrl+click, over a local network and over Tailscale.

Step 2, git and editor:

8. Blame, diff mode, branches, fingerprint, pull and switch as requests to the
   `Handler`. Their code in `git.rs` and `diff.rs` already takes a root and
   returns data, so it moves with few changes. The GitHub calls (`gh`) run on
   the remote machine too, with its login.
9. Open in editor for a remote file: a terminal with
   `ssh -t <host> nvim +<line> <path>`.
10. Check a macOS server build.

## Not in this plan

- Editing files. Rubyscope stays read only.
- Port forwarding, a daemon that keeps running, or one server for several
  laptops. A server lives as long as its ssh connection.
- Windows.

## Questions to settle

- **Encoding.** JSON lines first. Is a large file (several MB, or a big
  generated schema file) fast enough? Decide after step 7's numbers.
- **Who starts the index build.** One server per window means two windows on
  the same remote project build two indexes. Fine at first; share later if it
  matters.
- **Pull and switch branch on a remote machine.** The local app can do both
  today. On a remote machine where an agent may be working, a switch could
  disturb it. Keep them, or make them local only?
- **Remote names in links.** bb gives its own machine names. Use them as
  they are, or let `remotes.toml` hold aliases?

## Status

Not started.
