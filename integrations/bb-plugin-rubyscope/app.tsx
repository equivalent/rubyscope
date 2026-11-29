// bb-plugin-rubyscope: opens Ruby file links from bb in Rubyscope.
//
// The plugin registers a file opener for Ruby and other text files. When you click such a
// link in a bb thread, the side panel tab sends a rubyscope:// link to the
// browser, so Rubyscope opens on the computer you sit at, at the linked line.
// The tab still shows bb's own preview, with a button to open the file again.
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { definePluginApp, useSdk } from "@get-bb/plugin-sdk/app";
import type { PluginFileOpenerProps, PluginFileOpenerSource } from "@get-bb/plugin-sdk/app";
import {
  RUBYSCOPE_EXTENSIONS,
  checkoutTarget,
  hostFileTarget,
  pickSourceFolder,
  rubyscopeLink,
  startsOnPlainClick,
  type LinkTarget,
} from "./rubyscope-link.ts";

type Sdk = ReturnType<typeof useSdk>;

// Rubyscope starts only right after you click (or right-click) a link to the
// same file. A tab that bb opens again after a page reload, or that mounts
// again when you come back to a thread, does not start it.
const CLICK_WINDOW_MS = 10_000;
// bb sets the line of the tab just after the click, so wait for it.
const LAUNCH_DELAY_MS = 150;

interface LinkClick {
  href: string;
  at: number;
  /** "contextmenu" when the link was right-clicked to pick an opener. */
  kind: string;
}
let lastClick: LinkClick | null = null;
const usedClicks = new WeakSet<LinkClick>();
const clickListeners = new Set<() => void>();

function rememberClick(event: Event) {
  const target = event.target;
  const anchor = target instanceof Element ? target.closest("a[href]") : null;
  if (!anchor) return;
  lastClick = { href: anchor.getAttribute("href") ?? "", at: performance.now(), kind: event.type };
  for (const listener of clickListeners) listener();
}

if (typeof document !== "undefined") {
  document.addEventListener("click", rememberClick, true);
  document.addEventListener("contextmenu", rememberClick, true);
}

function subscribeClicks(listener: () => void) {
  clickListeners.add(listener);
  return () => clickListeners.delete(listener);
}

/** True when the click was on a link to this file: a `file://` URL or a path
 * that ends with the file's path. */
function clickedLinkTo(click: LinkClick | null, path: string): boolean {
  if (!click || usedClicks.has(click) || performance.now() - click.at > CLICK_WINDOW_MS) return false;
  let href = click.href.split("#")[0].split("?")[0];
  try {
    href = decodeURIComponent(href);
  } catch {
    // Keep the raw text.
  }
  const want = path.replace(/^(\.\/)+/, "");
  return href === want || href.endsWith(want.startsWith("/") ? want : `/${want}`);
}

/** A phone or tablet has no Rubyscope, and an unknown link shows an error there. */
function canOpenDesktopApps(): boolean {
  if (/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent)) return false;
  return !window.matchMedia("(pointer: coarse)").matches;
}

function openInRubyscope(link: string) {
  window.location.href = link;
}

async function resolveTarget(
  sdk: Sdk,
  path: string,
  source: PluginFileOpenerSource,
): Promise<LinkTarget | null> {
  if (source.kind === "thread-storage") return null;
  if (source.kind === "host") return hostFileTarget(path);

  let root: string | null = null;
  let hostId = source.experimental_hostId ?? null;
  let projectId = source.projectId;
  if (source.environmentId) {
    const environment = await sdk.environments.get({ environmentId: source.environmentId });
    root = environment.path;
    hostId = environment.hostId ?? hostId;
    projectId = environment.projectId ?? projectId;
  }
  let projectFolder: string | null = null;
  if (projectId) {
    const project = await sdk.projects.get({ projectId }).catch(() => null);
    projectFolder = project ? pickSourceFolder(project.sources, hostId) : null;
  }
  root ??= projectFolder;
  return root ? checkoutTarget(root, path, projectFolder) : null;
}

function useTarget(path: string, source: PluginFileOpenerSource) {
  const sdk = useSdk();
  const [state, setState] = useState<{ target: LinkTarget | null; error: string | null }>({
    target: null,
    error: null,
  });
  const { kind, environmentId, projectId, experimental_hostId: hostId } = source;
  useEffect(() => {
    let current = true;
    setState({ target: null, error: null });
    resolveTarget(sdk, path, { kind, environmentId, projectId, threadId: null, experimental_hostId: hostId }).then(
      (target) => current && setState({ target, error: null }),
      (cause: unknown) =>
        current && setState({ target: null, error: cause instanceof Error ? cause.message : String(cause) }),
    );
    return () => {
      current = false;
    };
  }, [sdk, path, kind, environmentId, projectId, hostId]);
  return state;
}

function RubyscopeTab({ path, source, experimental_lineRange: lineRange, Original }: PluginFileOpenerProps) {
  const { target, error } = useTarget(path, source);
  const line = lineRange?.startLineNumber ?? null;
  const link = target ? rubyscopeLink(target, line) : null;
  const [opened, setOpened] = useState(false);
  const linkRef = useRef(link);
  linkRef.current = link;
  const click = useSyncExternalStore(subscribeClicks, () => lastClick);

  // Each click is used once. The link is read after a short wait, so it has
  // the line from this click and not from the one before.
  useEffect(() => {
    if (!link || !canOpenDesktopApps() || !clickedLinkTo(click, path)) return;
    if (click?.kind === "click" && !startsOnPlainClick(path)) return;
    usedClicks.add(click as LinkClick);
    setTimeout(() => {
      if (!linkRef.current) return;
      openInRubyscope(linkRef.current);
      setOpened(true);
    }, LAUNCH_DELAY_MS);
  }, [click, link, path]);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 items-center gap-2 border-b border-border px-3 py-1.5 text-xs text-muted-foreground">
        <span className="min-w-0 flex-1 truncate">
          {error
            ? `Rubyscope: cannot find this file's folder: ${error}`
            : !target
              ? source.kind === "thread-storage"
                ? "Rubyscope opens files from a project, not from thread storage."
                : "Rubyscope: finding the file..."
              : opened
                ? `Sent to Rubyscope${line ? `, line ${line}` : ""}. Nothing opened? Install Rubyscope with its bin/install.`
                : `Open in Rubyscope${line ? ` at line ${line}` : ""}.`}
        </span>
        {link ? (
          <a
            href={link}
            title={link}
            className="shrink-0 cursor-pointer rounded-md border border-input px-2 py-0.5 text-xs text-foreground no-underline hover:bg-state-hover"
            onClick={() => setOpened(true)}
          >
            Open in Rubyscope
          </a>
        ) : null}
      </div>
      <div className="min-h-0 flex-1">
        <Original />
      </div>
    </div>
  );
}

export default definePluginApp((app) => {
  app.slots.fileOpener({
    id: "rubyscope",
    title: "Rubyscope",
    extensions: RUBYSCOPE_EXTENSIONS,
    component: RubyscopeTab,
  });
});
