// Builds rubyscope:// links for the files bb shows. This file has no bb
// imports, so its tests run with plain Node: `node --test`.

/** Ruby file types. */
export const RUBY_EXTENSIONS = [
  "rb",
  "erb",
  "rake",
  "ru",
  "gemspec",
  "jbuilder",
  "haml",
  "slim",
  "builder",
  "rbs",
  "rbi",
  "thor",
];

/** Other text files that a Rails repo has. Rubyscope shows them with colors.
 * bb matches file openers by extension only, so files with no extension, such
 * as `Gemfile`, cannot be listed. */
export const OTHER_TEXT_EXTENSIONS = [
  "yml",
  "yaml",
  "json",
  "js",
  "mjs",
  "cjs",
  "ts",
  "tsx",
  "jsx",
  "coffee",
  "css",
  "scss",
  "sass",
  "html",
  "htm",
  "xml",
  "md",
  "markdown",
  "txt",
  "toml",
  "ini",
  "conf",
  "cfg",
  "sql",
  "graphql",
  "gql",
  "sh",
  "bash",
  "zsh",
  "lock",
  "csv",
  "dockerfile",
];

/** Every file type bb offers to open in Rubyscope. Where another plugin also
 * claims a type, bb uses that one by default, and Rubyscope stays in the
 * "Open with" menu and in Settings, Files. */
export const RUBYSCOPE_EXTENSIONS = [...RUBY_EXTENSIONS, ...OTHER_TEXT_EXTENSIONS];

/** Documents that bb renders well. No other plugin claims them, so Rubyscope
 * is their default opener. A plain click on one keeps bb's rendered preview;
 * Rubyscope starts only when you choose it from the right-click menu. */
const PREVIEW_FIRST = new Set(["md", "markdown", "html", "htm"]);

export function extensionOf(path: string): string {
  const name = path.split("/").pop() ?? "";
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : "";
}

/** Whether a plain left click on a link to this file starts Rubyscope. */
export function startsOnPlainClick(path: string): boolean {
  return !PREVIEW_FIRST.has(extensionOf(path));
}

/** What a link names. Rubyscope uses `file` when that file is on the
 * computer that opens the link, else `repo` and `path` in `~/git/<repo>`. */
export interface LinkTarget {
  file: string | null;
  repo: string | null;
  path: string | null;
}

/** A project source as bb returns it. */
export interface SourceFolder {
  hostId: string | null;
  path: string;
  isDefault?: boolean;
}

const REPO_NAME = /^[A-Za-z0-9._-]+$/;

/** The last folder name, when Rubyscope accepts it as a repo name. */
export function repoName(folder: string): string | null {
  const name = folder.replace(/\/+$/, "").split("/").pop() ?? "";
  return REPO_NAME.test(name) && name !== "." && name !== ".." ? name : null;
}

/** A path relative to a checkout, without a leading `./` or `/`. */
export function cleanRelativePath(rel: string): string {
  return rel.replace(/^(\.\/)+/, "").replace(/^\/+/, "");
}

export function joinPath(root: string, rel: string): string {
  return `${root.replace(/\/+$/, "")}/${cleanRelativePath(rel)}`;
}

/** `/srv/git/shop/app/models/order.rb` → repo `shop`, path `app/models/order.rb`. */
export function guessRepo(file: string): { repo: string; path: string } | null {
  const match = /\/git\/([^/]+)\/(.+)$/.exec(file);
  const repo = match ? repoName(match[1]) : null;
  return match && repo ? { repo, path: match[2] } : null;
}

/** The project folder on the given machine, else the default one. */
export function pickSourceFolder(
  sources: readonly SourceFolder[],
  hostId: string | null,
): string | null {
  const withPath = sources.filter((source) => source.path);
  const source =
    withPath.find((s) => hostId !== null && s.hostId === hostId) ??
    withPath.find((s) => s.isDefault) ??
    withPath[0];
  return source?.path ?? null;
}

/** A target for a file in a checkout: the full path, plus the repo name of
 * the project so other computers can find their own copy. */
export function checkoutTarget(
  root: string,
  rel: string,
  projectFolder: string | null,
): LinkTarget {
  const file = joinPath(root, rel);
  const repo = projectFolder ? repoName(projectFolder) : null;
  if (repo) return { file, repo, path: cleanRelativePath(rel) };
  const guess = guessRepo(file);
  return { file, repo: guess?.repo ?? null, path: guess?.path ?? null };
}

/** A target for an absolute file path on a machine. */
export function hostFileTarget(file: string): LinkTarget {
  const guess = guessRepo(file);
  return { file, repo: guess?.repo ?? null, path: guess?.path ?? null };
}

/** The rubyscope:// link, or null when the target names no file. */
export function rubyscopeLink(target: LinkTarget, line: number | null): string | null {
  const query = new URLSearchParams();
  if (target.file) query.set("file", target.file);
  if (target.repo && target.path) {
    query.set("repo", target.repo);
    query.set("path", target.path);
  }
  if (!query.has("file") && !query.has("repo")) return null;
  if (line !== null && Number.isInteger(line) && line > 0) {
    query.set("line", String(line));
  }
  return `rubyscope://open?${query.toString()}`;
}
