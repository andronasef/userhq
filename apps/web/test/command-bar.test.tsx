import * as React from "react";
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { CommandBar, CommandList, commandGroups, filterGroups } from "../components/command-bar";
import { DICTIONARIES } from "../lib/i18n/dictionaries";

const t: Parameters<typeof commandGroups>[0]["t"] = (path) =>
  path.split(".").reduce<any>((node, key) => node?.[key], DICTIONARIES.en) ?? path;

const work = { slug: "work", name: "Work" };
const base = {
  t,
  current: work,
  products: [{ slug: "app", name: "App" }],
  workspaces: [work, { slug: "other", name: "Other" }],
  canCreateWorkspace: false,
  isWorkspaceOwner: false,
};
const hrefs = (groups: ReturnType<typeof commandGroups>) =>
  groups.flatMap((group) => group.items.map((item) => item.href));
const labelled = (label: string) => [{ heading: "", items: [{ href: "/x", label }] }];

describe("commandGroups", () => {
  it("lists the workspace, its products, other workspaces and account pages", () => {
    const all = hrefs(commandGroups(base));
    expect(all).toEqual(
      expect.arrayContaining([
        "/dashboard/work",
        "/dashboard/work/team",
        "/dashboard/work/settings",
        "/dashboard/work/settings/api-keys",
        "/dashboard/work/settings/webhooks",
        "/dashboard/work/settings/ai",
        "/dashboard/work/app/board",
        "/dashboard/work/app/settings",
        "/dashboard/other",
        "/account",
      ]),
    );
    expect(new Set(all).size).toBe(all.length);
  });

  it("gates Create workspace and User Guide by role", () => {
    const without = hrefs(commandGroups(base));
    expect(without).not.toContain("/dashboard/new");
    expect(without).not.toContain("/guide");
    const withBoth = hrefs(commandGroups({ ...base, canCreateWorkspace: true, isWorkspaceOwner: true }));
    expect(withBoth).toContain("/dashboard/new");
    expect(withBoth).toContain("/guide");
  });

  it("lists only workspaces and account pages outside a workspace", () => {
    const all = hrefs(commandGroups({ ...base, current: undefined }));
    expect(all.filter((href) => href.startsWith("/dashboard/work/"))).toEqual([]);
    expect(all).toEqual(expect.arrayContaining(["/dashboard/work", "/dashboard/other"]));
  });
});

describe("filterGroups", () => {
  const groups = commandGroups(base);

  it("matches every word against heading and label, ignoring case", () => {
    expect(hrefs(filterGroups(groups, "app board"))).toEqual(["/dashboard/work/app/board"]);
    expect(hrefs(filterGroups(groups, "  APP Board "))).toEqual(["/dashboard/work/app/board"]);
    expect(filterGroups(groups, "")).toEqual(groups);
    expect(filterGroups(groups, "zzz")).toEqual([]);
  });

  it("ignores accents and Arabic hamza forms", () => {
    expect(hrefs(filterGroups(labelled("Paramètres"), "parametres"))).toEqual(["/x"]);
    expect(hrefs(filterGroups(labelled("إعدادات"), "اعدادات"))).toEqual(["/x"]);
  });
});

describe("command bar markup", () => {
  it("renders a combobox whose active option is the first one", () => {
    const html = renderToStaticMarkup(
      <CommandList groups={commandGroups(base)} onNavigate={() => undefined} />,
    );
    expect(html).toContain('role="combobox"');
    expect(html).toContain('role="listbox"');
    const firstOption = html.match(/<a [^>]*role="option"[^>]*>/)![0];
    const id = firstOption.match(/ id="([^"]+)"/)![1];
    expect(html).toContain(`aria-activedescendant="${id}"`);
    expect(firstOption).toContain('aria-selected="true"');
    expect(html.match(/aria-selected="true"/g)).toHaveLength(1);
  });

  it("renders a labelled header button that names its shortcut", () => {
    const html = renderToStaticMarkup(
      <CommandBar workspaces={[work]} canCreateWorkspace={false} isWorkspaceOwner={false} />,
    );
    expect(html).toContain('aria-label="Go to page"');
    expect(html).toContain('aria-keyshortcuts="Meta+K Control+K"');
  });
});
