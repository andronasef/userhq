import { SUPPORTED_LOCALES } from "@userhq/types";
import { describe, expect, it } from "vitest";
import { MESSAGES, msg, pickCurrentTranslation, type MessageKey } from "../src/i18n/messages.js";

const placeholders = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort();
const keys = Object.keys(MESSAGES.en) as MessageKey[];

describe("message catalog", () => {
  it.each(SUPPORTED_LOCALES)("%s has every English key, non-empty, with the same placeholders", (locale) => {
    expect(Object.keys(MESSAGES[locale]).sort()).toEqual([...keys].sort());
    for (const key of keys) {
      const value = MESSAGES[locale][key];
      expect(value.trim(), `${locale}:${key}`).not.toBe("");
      expect(placeholders(value), `${locale}:${key}`).toEqual(placeholders(MESSAGES.en[key]));
    }
  });

  it("keeps English identical to the strings email and push send today", () => {
    expect(msg("en", "emailSubjectOne", { title: "T" })).toBe('New comments on "T"');
    expect(msg("en", "emailIntro", { workspace: "W" })).toBe(
      "Here's what's new in conversations you're part of at W.",
    );
    expect(msg("en", "pushStatusTitlePreview", { title: "T" })).toBe("Status updated: T");
    expect(msg("en", "pushNewCommentBodyPreview", { title: "T" })).toBe('Comment on "T"');
  });
});

describe("msg", () => {
  it("replaces placeholders in the requested locale", () => {
    expect(msg("de", "emailSubjectMany", { count: 3, workspace: "Acme" })).toBe(
      "Neue Kommentare zu 3 Beiträgen bei Acme",
    );
  });

  it("falls back to English for a null or unknown locale", () => {
    const want = "New comments on 3 posts at Acme";
    expect(msg(null, "emailSubjectMany", { count: 3, workspace: "Acme" })).toBe(want);
    expect(msg("en", "emailSubjectMany", { count: 3, workspace: "Acme" })).toBe(want);
    expect(msg("xx", "emailSubjectMany", { count: 3, workspace: "Acme" })).toBe(want);
  });

  it("substitutes literally: special replacement patterns and placeholder-like values stay as written", () => {
    expect(msg("en", "pushReplyTitlePreview", { name: "$& {name}" })).toBe("$& {name} replied");
  });
});

describe("pickCurrentTranslation", () => {
  const row = {
    sourceLocale: "en",
    contentHash: "h1",
    translatedHash: "h1",
    translations: { de: { title: "Hallo" } },
  };

  it("returns the entry when current and the locale differs from the source", () => {
    expect(pickCurrentTranslation(row, "de")).toEqual({ title: "Hallo" });
  });

  it("returns null when stale, for the source locale, or when missing", () => {
    expect(pickCurrentTranslation({ ...row, translatedHash: "old" }, "de")).toBeNull();
    expect(pickCurrentTranslation({ ...row, translatedHash: null }, "de")).toBeNull();
    expect(pickCurrentTranslation({ ...row, sourceLocale: "de" }, "de")).toBeNull();
    expect(pickCurrentTranslation(row, "fr")).toBeNull();
  });
});
