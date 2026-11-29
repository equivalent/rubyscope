# Rubyscope plugin for bb

[bb](https://getbb.app) is an app for running coding agents. Its chat shows
links to files, such as `app/models/order.rb:40`. With this plugin, a click
on a link to a Ruby file opens the file in Rubyscope at that line, on the
computer you click from.

## What it does

- It adds Rubyscope as a file opener in bb for Ruby files (`.rb`, `.erb`,
  `.rake`, `.gemspec` and more) and for the other text files of a Rails repo
  (`.yml`, `.json`, `.js`, `.css`, `.md` and more). The full lists are in
  `rubyscope-link.ts`. bb matches openers by extension only, so a file with no
  extension, such as `Gemfile`, is not offered.
- Where another plugin also opens a type (bb's File Editor opens `.rb`,
  `.yml`, `.js` and many more), that plugin stays the default, and Rubyscope
  is in the right-click "Open with" menu. Settings, Files, File openers makes
  Rubyscope the default for a type.
- A plain click on a Markdown or HTML link keeps bb's rendered preview, with
  the "Open in Rubyscope" button. Rubyscope starts for those only when you
  choose it from the right-click menu.
- A click on such a link opens a tab in bb's side panel. The tab sends a
  `rubyscope://` link to your browser, and the browser starts Rubyscope.
  The tab also shows bb's normal preview, and an "Open in Rubyscope" button
  to send the link again.
- Rubyscope starts only right after a click on a link to that file. A tab
  that bb opens again after a page reload does not start it.
- On a phone or tablet, the tab shows only bb's preview.

The link has the full path of the file, and the project's repo name with the
path in the repo:

```
rubyscope://open?file=/srv/git/shop/app/models/order.rb&repo=shop&path=app/models/order.rb&line=40
```

Rubyscope opens the full path when that file is on your computer. Else it
opens the file from `~/git/shop`. So a link works on the machine that runs
the agent, and on any other computer that has a clone of the repo in `~/git`.

## Install

1. Install Rubyscope with `bin/install` on each computer you click from.
   On Linux this also makes Rubyscope the handler of `rubyscope://` links.
2. Install the plugin on the computer that runs the bb server:

   ```
   cd integrations/bb-plugin-rubyscope
   npm install
   bb plugin install . --yes
   ```

3. Another plugin can also open Ruby files. In bb, open Settings, then
   Files, then File openers, and choose "Rubyscope" for `.rb` files (and any
   other type that shows a different opener). bb keeps this choice in each
   browser, so do it once in each browser you use.
4. The first time, the browser asks if it may open Rubyscope. Allow it, and
   tick "always allow" so it does not ask again.

Right-click a file link and use "Open with" to choose Rubyscope or bb's
preview for one click.

## Develop

```
npm install
npm test           # the link tests, with plain Node
npm run typecheck
bb plugin dev      # rebuild and reload on every save
```
