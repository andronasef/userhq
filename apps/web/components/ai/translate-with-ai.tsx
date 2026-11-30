"use client";

import * as React from "react";
import { LoaderCircle, Sparkles } from "lucide-react";
import { toast } from "sonner";
import {
  AiEntryTranslateResultSchema,
  LOCALE_CATALOG,
  type AiEntryTranslateResult,
  type SupportedLocale,
} from "@userhq/types";
import { Alert } from "../ui/alert";
import { Button } from "../ui/button";
import { ConfirmDialog } from "../ui/confirm-dialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../ui/dialog";
import { apiFetch, ApiClientError } from "../../lib/api-client";
import { useI18n } from "../../lib/i18n/context";
import { boardApiBase } from "../../lib/tenant";
import { aiErrorMessageKey } from "./ai-provider-form";

export type TranslateKind = "changelog" | "faq" | "roadmap";
type Fields = Record<string, unknown>;

/** Empty tabs start selected; tabs that already have text do not. */
export function defaultTargetSelection(
  targets: SupportedLocale[],
  filled: SupportedLocale[],
): SupportedLocale[] {
  return targets.filter((l) => !filled.includes(l));
}

/** The selected locales whose tab already has text, so applying would overwrite it. */
export function overwrittenLocales(
  selected: SupportedLocale[],
  filled: SupportedLocale[],
): SupportedLocale[] {
  return selected.filter((l) => filled.includes(l));
}

/**
 * Builds the request body from an explicit key list per kind and never spreads `fields`, so a caller
 * passing extra keys (an internal roadmap field, say) cannot leak them to the provider (T-10-35).
 */
export function entryTranslateBody(
  kind: TranslateKind,
  sourceLocale: SupportedLocale,
  targetLocale: SupportedLocale,
  fields: Fields,
) {
  const picked =
    kind === "changelog"
      ? {
          title: fields.title,
          summary: fields.summary ?? null,
          content: fields.content ?? null,
        }
      : kind === "faq"
        ? { question: fields.question, answer: fields.answer }
        : {
            publicTitle: fields.publicTitle ?? null,
            publicDescription: fields.publicDescription ?? null,
          };
  return { kind, sourceLocale, targetLocale, fields: picked };
}

export interface TranslateWithAiProps {
  ws: string;
  product: string;
  kind: TranslateKind;
  /** The editor's main-field locale (the product default). */
  sourceLocale: SupportedLocale;
  /** Enabled locales without the source. */
  targets: SupportedLocale[];
  /** Target locales whose tab already has text. */
  filled: SupportedLocale[];
  /** Current source-locale fields, read when a request is made. */
  getFields: () => Fields;
  /** Nothing to translate yet. */
  disabled?: boolean;
  onDraft: (
    locale: SupportedLocale,
    fields: AiEntryTranslateResult["fields"],
  ) => void;
}

export function TranslateWithAi({
  ws,
  product,
  kind,
  sourceLocale,
  targets,
  filled,
  getFields,
  disabled = false,
  onDraft,
}: TranslateWithAiProps): React.JSX.Element | null {
  const { t, locale } = useI18n();
  const [open, setOpen] = React.useState(false);
  const [selected, setSelected] = React.useState<SupportedLocale[]>([]);
  const [confirmOpen, setConfirmOpen] = React.useState(false);
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  if (targets.length === 0) return null;

  const nativeName = (l: SupportedLocale) => LOCALE_CATALOG[l]?.nativeName ?? l;
  const overwritten = overwrittenLocales(selected, filled);

  const openDialog = () => {
    setSelected(defaultTargetSelection(targets, filled));
    setError(null);
    setOpen(true);
  };

  // One request per locale, in order. Drafts only reach editor state; the editor's own Save persists them.
  const run = async () => {
    setPending(true);
    setError(null);
    try {
      for (const target of selected) {
        const res = await apiFetch(
          `${boardApiBase("dashboard", ws, product)}/ai/translate-entry`,
          {
            method: "POST",
            body: entryTranslateBody(kind, sourceLocale, target, getFields()),
            schema: AiEntryTranslateResultSchema,
          },
        );
        onDraft(res.locale, res.fields);
      }
      setOpen(false);
      toast.success(t("ai.translateDone"));
    } catch (err) {
      setError(
        t(aiErrorMessageKey(err instanceof ApiClientError ? err.code : null)),
      );
    } finally {
      setPending(false);
    }
  };

  const translate = () => {
    if (overwritten.length > 0) setConfirmOpen(true);
    else void run();
  };

  const languages = new Intl.ListFormat(locale, { type: "conjunction" }).format(
    overwritten.map(nativeName),
  );

  return (
    <>
      <Button
        type="button"
        variant="outline"
        className="h-7 gap-1 px-2 text-xs"
        onClick={openDialog}
        disabled={disabled}
      >
        <Sparkles className="size-3.5" aria-hidden="true" />
        <span>{t("ai.translateWithAi")}</span>
      </Button>

      <Dialog open={open} onOpenChange={(next) => !pending && setOpen(next)}>
        <DialogContent
          className="max-w-md"
          onEscapeKeyDown={(e) => pending && e.preventDefault()}
          onInteractOutside={(e) => pending && e.preventDefault()}
        >
          <DialogHeader>
            <DialogTitle>{t("ai.translateWithAi")}</DialogTitle>
            <DialogDescription>{t("ai.targetsLabel")}</DialogDescription>
          </DialogHeader>

          <fieldset className="flex flex-col gap-1" disabled={pending}>
            <legend className="sr-only">{t("ai.targetsLabel")}</legend>
            {targets.map((code) => (
              <label
                key={code}
                className="flex cursor-pointer items-center gap-2 rounded-md p-2 hover:bg-muted/50"
              >
                <input
                  type="checkbox"
                  className="size-4 accent-foreground"
                  checked={selected.includes(code)}
                  onChange={(e) =>
                    setSelected((prev) =>
                      e.target.checked
                        ? [...prev, code]
                        : prev.filter((l) => l !== code),
                    )
                  }
                />
                <span className="text-sm" dir="auto">
                  {nativeName(code)}
                </span>
                {filled.includes(code) && (
                  <span
                    className="size-1.5 rounded-full bg-emerald-500 ring-2 ring-emerald-500/20"
                    title={t("ui.translationProvided")}
                  />
                )}
              </label>
            ))}
          </fieldset>

          {error && <Alert variant="destructive">{error}</Alert>}

          <DialogFooter>
            <Button
              type="button"
              variant="ghost"
              onClick={() => setOpen(false)}
              disabled={pending}
            >
              {t("common.cancel")}
            </Button>
            <Button
              type="button"
              onClick={translate}
              disabled={pending || selected.length === 0}
            >
              {pending ? (
                <>
                  <LoaderCircle
                    className="size-4 animate-spin"
                    aria-hidden="true"
                  />
                  <span>{t("ai.translating")}</span>
                </>
              ) : (
                <>
                  <Sparkles className="size-4" aria-hidden="true" />
                  <span>{t("ai.translate")}</span>
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={t("ai.translateWithAi")}
        description={t("ai.overwriteConfirm", { languages })}
        dismissLabel={t("common.cancel")}
        confirmLabel={t("ai.translate")}
        confirmVariant="default"
        pendingLabel={t("ai.translating")}
        onConfirm={run}
      />
    </>
  );
}
