import assert from "node:assert/strict";
import { test } from "node:test";
import {
  checkoutTarget,
  guessRepo,
  hostFileTarget,
  pickSourceFolder,
  RUBYSCOPE_EXTENSIONS,
  extensionOf,
  repoName,
  startsOnPlainClick,
  rubyscopeLink,
} from "./rubyscope-link.ts";

test("a checkout file gets its full path and the project's repo name", () => {
  const target = checkoutTarget(
    "/srv/worktrees/shop/feature-x",
    "app/models/order.rb",
    "/srv/git/shop",
  );
  assert.deepEqual(target, {
    file: "/srv/worktrees/shop/feature-x/app/models/order.rb",
    repo: "shop",
    path: "app/models/order.rb",
  });
  assert.equal(
    rubyscopeLink(target, 40),
    "rubyscope://open?file=%2Fsrv%2Fworktrees%2Fshop%2Ffeature-x%2Fapp%2Fmodels%2Forder.rb&repo=shop&path=app%2Fmodels%2Forder.rb&line=40",
  );
});

test("a path with spaces and ./ is encoded and cleaned", () => {
  const target = checkoutTarget("/srv/git/shop/", "./app/my models/line item.rb", "/srv/git/shop");
  assert.equal(target.file, "/srv/git/shop/app/my models/line item.rb");
  assert.equal(target.path, "app/my models/line item.rb");
  const link = rubyscopeLink(target, null) ?? "";
  assert.ok(link.includes("path=app%2Fmy+models%2Fline+item.rb"), link);
  assert.ok(!link.includes("line="), link);
});

test("without a project, the repo comes from a ~/git folder in the path", () => {
  assert.deepEqual(checkoutTarget("/srv/git/shop", "app/a.rb", null), {
    file: "/srv/git/shop/app/a.rb",
    repo: "shop",
    path: "app/a.rb",
  });
  assert.deepEqual(hostFileTarget("/srv/notes/a.rb"), {
    file: "/srv/notes/a.rb",
    repo: null,
    path: null,
  });
  assert.equal(rubyscopeLink(hostFileTarget("/srv/notes/a.rb"), 3), "rubyscope://open?file=%2Fsrv%2Fnotes%2Fa.rb&line=3");
});

test("a bad line or an empty target gives no line or no link", () => {
  const target = hostFileTarget("/srv/git/shop/a.rb");
  for (const line of [0, -2, 1.5, Number.NaN]) {
    assert.ok(!(rubyscopeLink(target, line) ?? "").includes("line="), String(line));
  }
  assert.equal(rubyscopeLink({ file: null, repo: null, path: null }, 1), null);
  assert.equal(rubyscopeLink({ file: null, repo: "shop", path: null }, 1), null);
});

test("repo names that Rubyscope refuses are not sent", () => {
  assert.equal(repoName("/srv/git/shop/"), "shop");
  assert.equal(repoName("/srv/git/my shop"), null);
  assert.equal(repoName("/srv/git/.."), null);
  assert.equal(guessRepo("/srv/git/my shop/a.rb"), null);
});

test("the project folder on the file's machine wins", () => {
  const sources = [
    { hostId: "host_a", path: "/a/git/shop", isDefault: true },
    { hostId: "host_b", path: "/b/code/shop-main", isDefault: false },
  ];
  assert.equal(pickSourceFolder(sources, "host_b"), "/b/code/shop-main");
  assert.equal(pickSourceFolder(sources, "host_c"), "/a/git/shop");
  assert.equal(pickSourceFolder(sources, null), "/a/git/shop");
  assert.equal(pickSourceFolder([], "host_a"), null);
});

test("every file type has a form bb accepts, once", () => {
  for (const ext of RUBYSCOPE_EXTENSIONS) {
    assert.match(ext, /^[a-z0-9]+(?:[_-][a-z0-9]+)*$/, ext);
  }
  assert.equal(new Set(RUBYSCOPE_EXTENSIONS).size, RUBYSCOPE_EXTENSIONS.length);
  for (const ext of ["rb", "yml", "json", "js", "md"]) {
    assert.ok(RUBYSCOPE_EXTENSIONS.includes(ext), ext);
  }
});

test("a plain click on a document keeps bb's preview", () => {
  assert.equal(extensionOf("docs/Guide.MD"), "md");
  assert.equal(extensionOf("Gemfile"), "");
  assert.equal(extensionOf(".env"), "");
  assert.equal(startsOnPlainClick("README.md"), false);
  assert.equal(startsOnPlainClick("public/404.html"), false);
  assert.equal(startsOnPlainClick("app/models/order.rb"), true);
  assert.equal(startsOnPlainClick("config/locales/en.yml"), true);
});
