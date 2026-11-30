"use client";

import * as React from "react";
import { Info, Languages } from "lucide-react";
import { PlainText } from "@/components/plain-text";
import { useI18n } from "@/lib/i18n/context";
import { cn } from "@/lib/utils";

/** Language name of a code in the display language; the code itself when Intl cannot name it. */
export function languageName(code: string, displayLocale: string): string {
  try {
    return (
      new Intl.DisplayNames([displayLocale], { type: "language" }).of(code) ??
      code
    );
  } catch {
    return code;
  }
}

interface ScopeValue {
  sourceLocale: string | null;
  hasTranslation: boolean;
  showOriginal: boolean;
  toggle: () => void;
}

const TranslationContext = React.createContext<ScopeValue | null>(null);

/** One scope per post or comment: its toggle swaps every TranslatedValue inside it together (D-11). */
export function TranslationScope({
  sourceLocale,
  translationLocale,
  children,
}: {
  sourceLocale: string | null;
  translationLocale: string | null;
  children: React.ReactNode;
}): React.JSX.Element {
  const [showOriginal, setShowOriginal] = React.useState(false);
  const value = React.useMemo<ScopeValue>(
    () => ({
      sourceLocale,
      hasTranslation: translationLocale !== null,
      showOriginal,
      toggle: () => setShowOriginal((v) => !v),
    }),
    [sourceLocale, translationLocale, showOriginal],
  );
  return (
    <TranslationContext.Provider value={value}>
      {children}
    </TranslationContext.Provider>
  );
}

/** Translated text is only ever a React text node or PlainText, never HTML (T-10-32). */
export function TranslatedValue({
  original,
  translated,
  plain,
  className,
}: {
  original: string;
  translated?: string | null;
  plain?: boolean;
  className?: string;
}): React.JSX.Element {
  const scope = React.useContext(TranslationContext);
  const useTranslated = Boolean(
    scope?.hasTranslation && !scope.showOriginal && translated,
  );
  const text = useTranslated ? (translated as string) : original;
  if (plain) return <PlainText text={text} className={className} dir="auto" />;
  return <>{text}</>;
}

export function TranslationToggle({
  className,
}: {
  className?: string;
}): React.JSX.Element | null {
  const { t, locale } = useI18n();
  const scope = React.useContext(TranslationContext);
  if (!scope?.hasTranslation) return null;
  return (
    <div
      className={cn(
        "mt-1 flex flex-wrap items-center gap-1 text-xs text-muted-foreground",
        className,
      )}
    >
      <Languages className="size-3.5" aria-hidden="true" />
      <span>
        {scope.sourceLocale
          ? t("ai.translatedFrom", {
              language: languageName(scope.sourceLocale, locale),
            })
          : t("ai.translatedAutomatically")}
      </span>
      <span aria-hidden="true">·</span>
      <button
        type="button"
        onClick={scope.toggle}
        className="inline-flex min-h-6 items-center font-semibold underline-offset-2 hover:text-foreground hover:underline"
      >
        {scope.showOriginal ? t("ai.showTranslation") : t("ai.showOriginal")}
      </button>
    </div>
  );
}

/** Admin only (AIT-07): enabledLocales is null for everyone else, so this renders nothing for them. */
export function SourceLocaleNotice({
  sourceLocale,
  enabledLocales,
}: {
  sourceLocale: string | null;
  enabledLocales: string[] | null | undefined;
}): React.JSX.Element | null {
  const { t, locale } = useI18n();
  if (!enabledLocales || !sourceLocale || enabledLocales.includes(sourceLocale))
    return null;
  return (
    <p
      role="note"
      className="mt-1 flex items-center gap-1 text-xs text-muted-foreground"
    >
      <Info className="size-3.5 shrink-0" aria-hidden="true" />
      {t("ai.sourceOutsideLocales", {
        language: languageName(sourceLocale, locale),
      })}
    </p>
  );
}
