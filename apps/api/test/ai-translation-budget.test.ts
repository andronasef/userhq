import { describe, it, expect } from "vitest";
import { AI_MAX_PROVIDERS, SUPPORTED_LOCALES, POST_BODY_MAX, POST_TITLE_MAX } from "@userhq/types";
import { TRANSLATE_JOB_EXPIRE_SECONDS } from "../src/ai/queue.service.js";
import { planTranslationCalls, translationDeadlineMs, translationMaxTokens } from "../src/ai/translation.service.js";

describe("translation call budget (WR-04)", () => {
  const longest = POST_BODY_MAX + POST_TITLE_MAX;

  it("every locale is planned exactly once, evenly split", () => {
    for (const len of [10, 600, 1500, 1800, 5000, longest]) {
      const groups = planTranslationCalls(SUPPORTED_LOCALES, len);
      expect(groups.flat()).toEqual([...SUPPORTED_LOCALES]);
      const sizes = groups.map(g => g.length);
      expect(Math.max(...sizes) - Math.min(...sizes)).toBeLessThanOrEqual(1);
    }
    expect(planTranslationCalls(SUPPORTED_LOCALES, 40)).toHaveLength(1);
    expect(planTranslationCalls(SUPPORTED_LOCALES, 1800).map(g => g.length)).toEqual([5, 4, 4]);
  });

  it("a call's deadline scales with its output size and is capped", () => {
    expect(translationDeadlineMs(100)).toBe(32_000);
    expect(translationDeadlineMs(4_000)).toBe(110_000);
    expect(translationDeadlineMs(16_000)).toBe(150_000);
  });

  it("the worst case of one job failing over through every provider (each planned call plus the missing-locale call, each at its deadline) fits the job expiry", () => {
    const groups = planTranslationCalls(SUPPORTED_LOCALES, longest);
    const widest = Math.max(...groups.map(g => g.length));
    const perCall = translationDeadlineMs(translationMaxTokens(longest, widest));
    const missingCall = translationDeadlineMs(translationMaxTokens(longest, SUPPORTED_LOCALES.length));
    expect(AI_MAX_PROVIDERS * (groups.length * perCall + missingCall)).toBeLessThan(TRANSLATE_JOB_EXPIRE_SECONDS * 1000);
  });
});
