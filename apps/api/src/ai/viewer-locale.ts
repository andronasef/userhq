import { DEFAULT_LOCALE, isSupportedLocale, normalizeLocale, type SupportedLocale } from "@userhq/types";

const LOCALE_COOKIE = "userhq_locale";

function parse(raw: string | null | undefined): SupportedLocale | null {
  if (!raw) return null;
  // normalizeLocale returns its fallback for anything unsupported; null is the "no match" signal here.
  const locale = normalizeLocale(raw, null as unknown as SupportedLocale);
  return isSupportedLocale(locale) ? locale : null;
}

/**
 * Locale for reading user content (posts, comments): ?lang, the locale cookie, the signed-in user's stored
 * language (D-16), then Accept-Language. Deliberately not filtered by the product's enabledLocales (D-05): a reader
 * gets their own language even if the product UI has not enabled it.
 */
export function resolveViewerLocale(req: {
  query?: Record<string, unknown>;
  headers?: { cookie?: string; "accept-language"?: string };
  user?: { locale?: string | null } | null;
}): SupportedLocale {
  const lang = req.query?.lang;
  const fromQuery = parse(typeof lang === "string" ? lang : null);
  if (fromQuery) return fromQuery;

  const cookie = new RegExp(`(?:^|;\\s*)${LOCALE_COOKIE}=([^;]*)`).exec(req.headers?.cookie ?? "")?.[1];
  let decoded: string | undefined;
  try {
    decoded = cookie === undefined ? undefined : decodeURIComponent(cookie);
  } catch {
    decoded = undefined;
  }
  const fromCookie = parse(decoded);
  if (fromCookie) return fromCookie;

  const fromAccount = parse(req.user?.locale);
  if (fromAccount) return fromAccount;

  const tags = (req.headers?.["accept-language"] ?? "")
    .split(",")
    .map(part => {
      const [tag = "", q] = part.trim().split(";");
      const weight = q ? parseFloat(q.replace("q=", "")) : 1;
      return { tag: tag.trim(), q: Number.isNaN(weight) ? 0 : weight };
    })
    .sort((a, b) => b.q - a.q);
  for (const { tag } of tags) {
    const locale = parse(tag);
    if (locale) return locale;
  }
  return DEFAULT_LOCALE;
}
