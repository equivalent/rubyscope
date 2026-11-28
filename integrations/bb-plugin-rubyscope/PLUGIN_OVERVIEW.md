Click a link to a Ruby file in a bb thread, and Rubyscope opens the file at
that line on the computer you click from.

## What you get

- Rubyscope as a file opener for Ruby files (`.rb`, `.erb`, `.rake` and more).
- A side panel tab with bb's preview and an "Open in Rubyscope" button.

## How it works

The tab sends a `rubyscope://` link to your browser, and the browser starts
Rubyscope. The link has the full path of the file and the repo name, so it
works on the agent's machine and on any computer with a clone in `~/git`.
Nothing leaves your computers.
