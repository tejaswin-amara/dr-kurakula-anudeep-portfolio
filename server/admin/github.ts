// Store on GitHub: every save is one commit on the configured branch, made with a fine-grained token.
import { fail } from "../../scripts/admin/core.mjs";

const encodePath = (p: string) => p.split("/").map(encodeURIComponent).join("/");

function utf8ToBase64(text: string) {
  const bytes = new TextEncoder().encode(text);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000)
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
const base64ToUtf8 = (b64: string) =>
  new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\s/g, "")), (c) => c.charCodeAt(0)));

export type GithubEnv = {
  GITHUB_REPO?: string;
  GITHUB_BRANCH?: string;
  GITHUB_TOKEN?: string;
};
type WriteOptions = { version?: string; message?: string; base64?: boolean; create?: boolean };
type RemoveOptions = { version?: string; message?: string };

export function createGithubStore(env: GithubEnv, fetchImpl: typeof fetch = fetch) {
  const { GITHUB_REPO: repo, GITHUB_BRANCH: branch = "main", GITHUB_TOKEN: token } = env;
  const call = async (path: string, init: RequestInit = {}) => {
    const res = await fetchImpl(`https://api.github.com/repos/${repo}/${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "portfolio-admin",
        ...(init.body ? { "Content-Type": "application/json" } : {}),
      },
    });
    if (res.status === 401 || res.status === 403)
      throw fail(502, "GitHub refused the access token. Check GITHUB_TOKEN.");
    if (res.status === 404) throw fail(404, "File not found on GitHub");
    if (res.status === 409 || res.status === 422)
      throw fail(
        409,
        "This file changed on GitHub since you opened it, or the name is taken. Reload and try again.",
      );
    if (!res.ok) throw fail(502, `GitHub returned ${res.status}`);
    // biome-ignore lint/suspicious/noExplicitAny: GitHub's JSON is read field by field below.
    return (await res.json()) as any;
  };
  const note = `Committed to ${branch}. The site rebuilds in about a minute.`;

  return {
    list: async () => {
      const tree = await call(`git/trees/${encodeURIComponent(branch)}?recursive=1`);
      if (tree.truncated)
        throw fail(502, "The repository is too large for GitHub to list in one go");
      return tree.tree
        .filter((e: { type: string }) => e.type === "blob")
        .map((e: { path: string; sha: string }) => ({ path: e.path, version: e.sha }));
    },
    read: async (path: string) => {
      const f = await call(`contents/${encodePath(path)}?ref=${encodeURIComponent(branch)}`);
      if (typeof f.content !== "string") throw fail(422, "File is too large to edit here");
      return { text: base64ToUtf8(f.content), version: f.sha };
    },
    write: async (
      path: string,
      content: string,
      { version, message, base64, create }: WriteOptions = {},
    ) => {
      if (!create && !version) throw fail(400, "Missing version. Reload the file and try again.");
      const out = await call(`contents/${encodePath(path)}`, {
        method: "PUT",
        body: JSON.stringify({
          message,
          branch,
          content: base64 ? content : utf8ToBase64(content),
          ...(create ? {} : { sha: version }),
        }),
      });
      return {
        message: note,
        version: out.content?.sha,
        commit: out.commit?.html_url,
      };
    },
    remove: async (path: string, { version, message }: RemoveOptions = {}) => {
      if (!version) throw fail(400, "Missing version. Reload the file and try again.");
      const out = await call(`contents/${encodePath(path)}`, {
        method: "DELETE",
        body: JSON.stringify({ message, branch, sha: version }),
      });
      return { message: note, commit: out.commit?.html_url };
    },
  };
}
