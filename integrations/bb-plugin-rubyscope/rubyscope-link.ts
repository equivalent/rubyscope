// Builds rubyscope:// links for the files bb shows. This file has no bb
// imports, so its tests run with plain Node: `node --test`.

/** File types that open in Rubyscope when you click a link to them in bb. */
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
];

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
