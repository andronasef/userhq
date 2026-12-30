"use client";

import * as React from "react";
import Link from "next/link";
import { Search } from "lucide-react";
import { useI18n, type I18nContextValue } from "../lib/i18n/context";
import { cn } from "../lib/utils";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "./ui/dialog";
import { Input } from "./ui/input";

interface NamedPage {
  slug: string;
  name: string;
}

export interface CommandGroup {
  heading: string;
  items: { href: string; label: string }[];
}

interface CommandData {
  /** The workspace being viewed; absent outside /dashboard/[ws]. */
  current?: NamedPage;
  /** Products of the current workspace. */
  products?: NamedPage[];
  workspaces: NamedPage[];
  canCreateWorkspace: boolean;
  isWorkspaceOwner: boolean;
}

export function commandGroups({
  t,
  current,
  products = [],
  workspaces,
  canCreateWorkspace,
  isWorkspaceOwner,
}: CommandData & { t: I18nContextValue["t"] }): CommandGroup[] {
  const groups: CommandGroup[] = [];
  if (current) {
    const base = `/dashboard/${current.slug}`;
    const settings = t("settings.title");
    groups.push({
      heading: current.name,
      items: [
        { href: base, label: t("nav.overview") },
        { href: `${base}?tab=requests`, label: t("workspace.tabRequests") },
        { href: `${base}?tab=comments`, label: t("workspace.tabComments") },
        { href: `${base}?tab=products`, label: t("workspace.tabProducts") },
        { href: `${base}/team`, label: t("nav.team") },
        { href: `${base}/settings`, label: `${settings} · ${t("settings.tabGeneral")}` },
        { href: `${base}/settings/api-keys`, label: `${settings} · ${t("settings.tabApiKeys")}` },
        { href: `${base}/settings/webhooks`, label: `${settings} · ${t("settings.tabWebhooks")}` },
        { href: `${base}/settings/ai`, label: `${settings} · ${t("settings.tabAi")}` },
        { href: `${base}/new`, label: t("nav.addNewProduct") },
      ],
    });
    for (const product of products) {
      const path = `${base}/${product.slug}`;
      groups.push({
        heading: product.name,
        items: [
          { href: `${path}/board`, label: t("nav.board") },
          { href: `${path}/roadmap`, label: t("nav.roadmap") },
          { href: `${path}/changelog`, label: t("nav.changelog") },
          { href: `${path}/faq`, label: t("nav.faq") },
          { href: `${path}/categories`, label: t("categories.title") },
          { href: `${path}/statuses`, label: t("statuses.title") },
          { href: `${path}/users`, label: t("nav.users") },
          { href: `${path}/settings`, label: t("nav.settings") },
        ],
      });
    }
  }

  const others = workspaces
    .filter((workspace) => workspace.slug !== current?.slug)
    .map((workspace) => ({ href: `/dashboard/${workspace.slug}`, label: workspace.name }));
  if (canCreateWorkspace) others.push({ href: "/dashboard/new", label: t("workspace.createWorkspace") });
  const account = [{ href: "/account", label: t("ui.accountSettings") }];
  if (isWorkspaceOwner) account.push({ href: "/guide", label: t("nav.userGuide") });
  groups.push(
    { heading: t("workspace.workspaces"), items: others },
    { heading: t("common.account"), items: account },
  );

  return groups.filter((group) => group.items.length > 0);
}

/** Drops accents and Arabic hamza marks so they never block a match. */
const normalize = (text: string) => text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();

/** Keeps the items whose "heading label" contains every word of the query. */
export function filterGroups(groups: CommandGroup[], query: string): CommandGroup[] {
  const words = normalize(query).split(/\s+/).filter(Boolean);
  return groups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => {
        const text = normalize(`${group.heading} ${item.label}`);
        return words.every((word) => text.includes(word));
      }),
    }))
    .filter((group) => group.items.length > 0);
}

export function CommandList({
  groups,
  onNavigate,
}: {
  groups: CommandGroup[];
  onNavigate: () => void;
}): React.JSX.Element {
  const { t } = useI18n();
  const [query, setQuery] = React.useState("");
  const [active, setActive] = React.useState(0);
  const id = React.useId();
  const shown = filterGroups(groups, query);
  const items = shown.flatMap((group) => group.items);
  const activeId = items[active] ? `${id}-option-${active}` : undefined;

  React.useEffect(() => {
    if (activeId) document.getElementById(activeId)?.scrollIntoView({ block: "nearest" });
  }, [activeId, query]);

  const onKeyDown = (event: React.KeyboardEvent) => {
    // Enter that confirms CJK input must not navigate; Safari reports it as keyCode 229.
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      if (items.length) setActive((active + step + items.length) % items.length);
    } else if (event.key === "Enter") {
      event.preventDefault();
      // A real click, so keyboard and mouse share one navigation path.
      if (activeId) document.getElementById(activeId)?.click();
    }
  };

  return (
    <>
      <Input
        role="combobox"
        aria-expanded="true"
        aria-controls={`${id}-list`}
        aria-activedescendant={activeId}
        aria-autocomplete="list"
        aria-label={t("nav.quickNav")}
        placeholder={t("nav.quickNav")}
        autoComplete="off"
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          setActive(0);
        }}
        onKeyDown={onKeyDown}
      />
      <div
        id={`${id}-list`}
        role="listbox"
        aria-label={t("nav.quickNav")}
        className="flex flex-col gap-3 max-h-[min(24rem,50dvh)] overflow-y-auto"
      >
        {shown.map((group, groupIndex) => (
          <div
            key={group.items[0].href}
            role="group"
            aria-labelledby={`${id}-group-${groupIndex}`}
            className="flex flex-col gap-0.5"
          >
            <div
              id={`${id}-group-${groupIndex}`}
              role="presentation"
              className="text-xs font-semibold text-muted-foreground text-start px-3 py-1 truncate shrink-0"
            >
              {group.heading}
            </div>
            {group.items.map((item) => {
              const index = items.indexOf(item);
              return (
                <Link
                  key={item.href}
                  id={`${id}-option-${index}`}
                  href={item.href}
                  role="option"
                  aria-selected={index === active}
                  tabIndex={-1}
                  // Otherwise opening the bar prefetches every visible page.
                  prefetch={false}
                  onClick={onNavigate}
                  // Not onMouseEnter: keyboard scrolling moves rows under a still pointer.
                  onMouseMove={() => setActive(index)}
                  className={cn(
                    "flex items-center shrink-0 h-9 px-3 rounded-md text-sm text-foreground text-start",
                    index === active && "bg-[var(--brand-selection)] text-[var(--primary-text)] font-semibold",
                  )}
                >
                  <span className="truncate">{item.label}</span>
                </Link>
              );
            })}
          </div>
        ))}
      </div>
      {items.length === 0 && (
        <p role="status" className="px-3 text-sm text-muted-foreground">
          {t("nav.quickNavEmpty")}
        </p>
      )}
    </>
  );
}

/** Header button, Cmd+K / Ctrl+K shortcut and the dialog. Mount once per page. */
export function CommandBar(props: CommandData): React.JSX.Element {
  const { t } = useI18n();
  const [open, setOpen] = React.useState(false);

  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return;
      // The physical key covers Arabic and Russian layouts. A Latin letter other than
      // K there (Colemak, Dvorak) is that letter's shortcut, so leave it alone.
      const isK =
        event.key.toLowerCase() === "k" || (event.code === "KeyK" && !/^[a-z]$/i.test(event.key));
      if (!isK) return;
      event.preventDefault();
      setOpen((value) => !value);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  const label = t("nav.quickNav");

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label={label}
          aria-keyshortcuts="Meta+K Control+K"
          title={`${label} (⌘K / Ctrl+K)`}
          className="size-8 rounded-md text-muted-foreground hover:text-foreground"
        >
          <Search className="size-4 shrink-0" aria-hidden="true" />
        </Button>
      </DialogTrigger>
      {/* Pinned near the top so the box does not jump as results shrink. */}
      <DialogContent aria-describedby={undefined} className="top-[10vh] translate-y-0">
        <DialogHeader className="text-start">
          <DialogTitle>{label}</DialogTitle>
        </DialogHeader>
        <CommandList groups={commandGroups({ t, ...props })} onNavigate={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}
