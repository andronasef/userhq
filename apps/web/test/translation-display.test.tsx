import * as React from "react";
import { describe, it, expect, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ back: vi.fn(), push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));

import {
  TranslationScope,
  TranslatedValue,
  TranslationToggle,
  SourceLocaleNotice,
  languageName,
} from "../components/post/translation";
import { PostRow } from "../components/board/post-row";
import { CommentItem } from "../components/post/comment-item";
import { PageHeader } from "../components/page-header";
import { resolveLocale } from "../lib/i18n";
import type { PublicComment, PublicPostRow } from "@userhq/types";

const html = (node: React.ReactElement) => renderToStaticMarkup(node);

describe("languageName", () => {
  it("names a language in the display language and passes an unknown code through", () => {
    expect(languageName("de", "en")).toBe("German");
    expect(languageName("ja", "de")).toBe("Japanisch");
    expect(languageName("not a code!", "en")).toBe("not a code!");
  });
});

describe("TranslationScope", () => {
  const scoped = (translationLocale: string | null) =>
    html(
      <TranslationScope sourceLocale="de" translationLocale={translationLocale}>
        <TranslatedValue original="Dunkelmodus" translated="Dark mode" />
        <TranslationToggle />
      </TranslationScope>,
    );

  it("shows the translation with the toggle while a current translation exists", () => {
    const out = scoped("en");
    expect(out).toContain("Dark mode");
    expect(out).not.toContain("Dunkelmodus");
    expect(out).toContain("Translated from German");
    expect(out).toContain("Show original");
  });

  it("labels a source outside the platform locales by its language name", () => {
    const out = html(
      <TranslationScope sourceLocale="it" translationLocale="en">
        <TranslatedValue original="Modalità scura" translated="Dark mode" />
        <TranslationToggle />
      </TranslationScope>,
    );
    expect(out).toContain("Translated from Italian");
    expect(out).not.toContain("Translated automatically");
  });

  it("keeps the toggle, with a generic label, when the source language is unknown", () => {
    const out = html(
      <TranslationScope sourceLocale={null} translationLocale="en">
        <TranslatedValue original="Dunkelmodus" translated="Dark mode" />
        <TranslationToggle />
      </TranslationScope>,
    );
    expect(out).toContain("Dark mode");
    expect(out).toContain("Translated automatically");
    expect(out).not.toContain("Translated from");
    expect(out).toContain("Show original");
  });

  it("shows the original and no toggle without a translation, and outside any scope", () => {
    const out = scoped(null);
    expect(out).toContain("Dunkelmodus");
    expect(out).not.toContain("Translated from");
    expect(
      html(<TranslatedValue original="Dunkelmodus" translated="Dark mode" />),
    ).toBe("Dunkelmodus");
  });

  it("renders plain translations as text, never as markup", () => {
    const out = html(
      <TranslationScope sourceLocale="de" translationLocale="en">
        <TranslatedValue
          plain
          original="x"
          translated="<img src=x onerror=alert(1)> see https://example.com"
        />
      </TranslationScope>,
    );
    expect(out).not.toContain("<img");
    expect(out).toContain("&lt;img");
    expect(out).toContain('rel="nofollow noopener noreferrer"');
  });
});

describe("SourceLocaleNotice", () => {
  it("names the language when it is outside the enabled locales", () => {
    const out = html(
      <SourceLocaleNotice sourceLocale="ja" enabledLocales={["en", "fr"]} />,
    );
    expect(out).toContain("Japanese");
    expect(out).toContain('role="note"');
  });

  it("fires for a language outside the 13 platform locales, such as Italian", () => {
    const out = html(<SourceLocaleNotice sourceLocale="it" enabledLocales={["en"]} />);
    expect(out).toContain("Italian");
    expect(out).toContain('role="note"');
  });

  it("renders nothing for an enabled, missing or hidden (non-admin) case", () => {
    expect(
      html(<SourceLocaleNotice sourceLocale="en" enabledLocales={["en"]} />),
    ).toBe("");
    expect(
      html(<SourceLocaleNotice sourceLocale={null} enabledLocales={["en"]} />),
    ).toBe("");
    expect(
      html(<SourceLocaleNotice sourceLocale="ja" enabledLocales={null} />),
    ).toBe("");
  });
});

describe("PostRow", () => {
  const base: PublicPostRow = {
    number: 4,
    slug: "dunkelmodus",
    title: "Dunkelmodus",
    description: "Bitte hinzufügen",
    voteCount: 2,
    voted: false,
    commentCount: 0,
    createdAt: "2026-01-01T00:00:00.000Z",
    status: {
      id: "00000000-0000-4000-8000-000000000001",
      name: "Review",
      color: "#2563EB",
      type: "review",
    },
    category: null,
    sourceLocale: "de",
    translation: null,
  };

  it("renders the translated title and description without a per-row toggle", () => {
    const out = html(
      <PostRow
        ws="w"
        product="p"
        post={{
          ...base,
          translation: {
            locale: "en",
            title: "Dark mode",
            description: "Please add",
          },
        }}
      />,
    );
    expect(out).toContain("Dark mode");
    expect(out).toContain("Please add");
    expect(out).not.toContain("Bitte hinzufügen");
    expect(out).not.toContain("Show original");
    // slug and vote label keep the original title
    expect(out).toContain("/4-dunkelmodus");
    expect(out).toContain("Upvote Dunkelmodus");
  });

  it("renders the originals without a toggle when there is no translation", () => {
    const out = html(<PostRow ws="w" product="p" post={base} />);
    expect(out).toContain("Dunkelmodus");
    expect(out).toContain("Bitte hinzufügen");
    expect(out).not.toContain("Show original");
  });
});

describe("CommentItem", () => {
  const comment: PublicComment = {
    id: "00000000-0000-4000-8000-000000000002",
    author: {
      name: "Hans",
      image: null,
      isAdmin: false,
      deleted: false,
      badges: [],
    },
    body: "Danke!",
    createdAt: "2026-01-01T00:00:00.000Z",
    editedAt: null,
    version: 1,
    canEdit: false,
    canDelete: false,
    sourceLocale: "de",
    translation: { locale: "en", body: "Thanks!" },
  };
  const render = (c: PublicComment, enabledLocales?: string[] | null) =>
    html(
      <CommentItem
        comment={c}
        ws="w"
        product="p"
        postNumber={1}
        signedIn={false}
        viewerIsAdmin={false}
        enabledLocales={enabledLocales}
      />,
    );

  it("shows the translated body with the toggle, the original with no translation", () => {
    const out = render(comment);
    expect(out).toContain("Thanks!");
    expect(out).not.toContain("Danke!");
    expect(out).toContain("Translated from German");
    expect(out).toContain("Show original");

    const plain = render({ ...comment, translation: null });
    expect(plain).toContain("Danke!");
    expect(plain).not.toContain("Translated from");
  });

  it("shows the outside-locales notice only when enabledLocales is given (admin)", () => {
    expect(render(comment, ["en"])).toContain("Written in German");
    expect(render(comment, ["en", "de"])).not.toContain("Written in German");
    expect(render(comment)).not.toContain("Written in German");
    expect(render(comment, null)).not.toContain("Written in German");
  });
});

describe("PageHeader", () => {
  it("renders a string title unchanged and accepts a React node", () => {
    expect(html(<PageHeader title="Board" />)).toContain(">Board</h1>");
    expect(html(<PageHeader title={<span dir="auto">Dark</span>} />)).toContain(
      '<span dir="auto">Dark</span>',
    );
  });
});

describe("resolveLocale with a stored account language (D-16)", () => {
  it("puts the stored language after the cookie and before Accept-Language", () => {
    expect(resolveLocale({ storedLang: "fr", acceptLanguage: "ja" })).toBe(
      "fr",
    );
    expect(
      resolveLocale({
        cookieLang: "ko",
        storedLang: "fr",
        acceptLanguage: "ja",
      }),
    ).toBe("ko");
    expect(resolveLocale({ storedLang: null, acceptLanguage: "ja" })).toBe(
      "ja",
    );
  });
});
