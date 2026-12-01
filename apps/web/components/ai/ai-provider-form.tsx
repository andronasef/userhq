"use client";

import * as React from "react";
import { Languages, LoaderCircle, PlugZap, ShieldCheck, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  AiProviderSettingsSchema,
  AiSweepResultSchema,
  AiTestConnectionResultSchema,
  type AiProviderSettings,
} from "@userhq/types";
import { Alert } from "../ui/alert";
import { Button } from "../ui/button";
import { ConfirmDialog } from "../ui/confirm-dialog";
import { Field } from "../ui/field";
import { Input } from "../ui/input";
import { apiFetch, ApiClientError } from "../../lib/api-client";
import { useI18n } from "../../lib/i18n/context";
import type { DictionaryKey } from "../../lib/i18n";

const ERROR_KEYS: Record<string, DictionaryKey> = {
  provider_auth_failed: "ai.errAuth",
  provider_rate_limited: "ai.errRateLimited",
  provider_unreachable: "ai.errUnreachable",
  provider_model_not_found: "ai.errModelNotFound",
  provider_bad_output: "ai.errBadOutput",
  ai_not_configured: "ai.errNotConfigured",
  ai_rate_limited: "ai.errRateLimited",
  ai_bad_output: "ai.errBadOutput",
  invalid_url: "ai.errInvalidUrl",
  ai_api_key_required: "ai.errKeyRequired",
  ai_secrets_key_missing: "ai.secretsKeyMissing",
  ai_secrets_key_invalid: "ai.errSecretsKeyInvalid",
};

/** Maps a server error code to an ai.* copy key. Raw server messages are never shown. */
export function aiErrorMessageKey(code: string | null | undefined): DictionaryKey {
  return (code && ERROR_KEYS[code]) || "ai.errUnreachable";
}

export interface AiProviderFormProps {
  ws: string;
  initial: AiProviderSettings;
}

export function AiProviderForm({ ws, initial }: AiProviderFormProps): React.JSX.Element {
  const { t, locale } = useI18n();
  const [settings, setSettings] = React.useState(initial);
  const [baseUrl, setBaseUrl] = React.useState(initial.baseUrl ?? "");
  const [model, setModel] = React.useState(initial.model ?? "");
  // The key lives only in the DOM input (uncontrolled), never in React state or markup.
  const keyRef = React.useRef<HTMLInputElement>(null);
  const [hasKey, setHasKey] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [testing, setTesting] = React.useState(false);
  const [sweeping, setSweeping] = React.useState(false);
  const [removeOpen, setRemoveOpen] = React.useState(false);

  const base = `/api/v1/workspaces/${ws}/ai`;
  const errorText = (err: unknown) =>
    t(aiErrorMessageKey(err instanceof ApiClientError ? err.code : null));
  const canSave =
    settings.secretsKeyConfigured &&
    !saving &&
    baseUrl.trim() !== "" &&
    model.trim() !== "" &&
    (settings.configured || hasKey);

  const clearKey = () => {
    if (keyRef.current) keyRef.current.value = "";
    setHasKey(false);
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSave) return;
    setSaving(true);
    try {
      const apiKey = keyRef.current?.value ?? "";
      const next = await apiFetch(base, {
        method: "PUT",
        body: { baseUrl: baseUrl.trim(), model: model.trim(), ...(apiKey ? { apiKey } : {}) },
        schema: AiProviderSettingsSchema,
      });
      setSettings(next);
      clearKey();
      toast.success(t("ai.saved"));
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setSaving(false);
    }
  };

  const test = async () => {
    setTesting(true);
    try {
      const res = await apiFetch(`${base}/test`, {
        method: "POST",
        body: {},
        schema: AiTestConnectionResultSchema,
      });
      setSettings((s) => ({ ...s, lastTestedAt: res.lastTestedAt ?? s.lastTestedAt }));
      if (res.ok) toast.success(t("ai.testOk"));
      else toast.error(t(aiErrorMessageKey(res.code)));
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setTesting(false);
    }
  };

  const sweep = async () => {
    setSweeping(true);
    try {
      const res = await apiFetch(`${base}/sweep`, {
        method: "POST",
        body: {},
        schema: AiSweepResultSchema,
      });
      if (res.posts + res.comments === 0) toast.success(t("ai.sweepNothing"));
      else toast.success(t("ai.sweepQueued", { posts: res.posts, comments: res.comments }));
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setSweeping(false);
    }
  };

  const remove = async () => {
    await apiFetch(base, { method: "DELETE" });
    setSettings((s) => ({
      ...s,
      configured: false,
      baseUrl: null,
      model: null,
      apiKeyMask: null,
      lastTestedAt: null,
    }));
    setBaseUrl("");
    setModel("");
    clearKey();
    toast.success(t("ai.removed"));
  };

  const lastTested = settings.lastTestedAt
    ? new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(
        new Date(settings.lastTestedAt),
      )
    : null;

  return (
    <section className="rounded-lg border border-border bg-card p-6 space-y-6">
      <div className="space-y-1">
        <h2 className="text-base font-semibold leading-tight">{t("ai.providerTitle")}</h2>
        <p className="text-sm text-muted-foreground">{t("ai.providerDesc")}</p>
      </div>
      {!settings.secretsKeyConfigured && (
        <Alert variant="destructive">{t("ai.secretsKeyMissing")}</Alert>
      )}
      <form onSubmit={save} className="max-w-xl space-y-6">
        <div className="space-y-4">
          <Field id="ai-base-url" label={t("ai.baseUrl")}>
            <Input
              type="url"
              dir="ltr"
              placeholder="https://api.openai.com/v1"
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
            />
          </Field>
          <Field id="ai-model" label={t("ai.model")}>
            <Input dir="ltr" value={model} onChange={(e) => setModel(e.target.value)} />
          </Field>
          <Field
            id="ai-api-key"
            label={t("ai.apiKey")}
            helper={
              settings.configured && settings.apiKeyMask
                ? t("ai.apiKeyKeep", { mask: settings.apiKeyMask })
                : undefined
            }
          >
            <Input
              ref={keyRef}
              type="password"
              dir="ltr"
              autoComplete="off"
              onChange={(e) => setHasKey(e.target.value !== "")}
            />
          </Field>
        </div>
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <ShieldCheck className="size-4 shrink-0" aria-hidden />
          <span>{t("ai.privacyNotice")}</span>
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" disabled={!canSave}>
            {saving && <LoaderCircle className="size-4 animate-spin" />}
            {t("ai.save")}
          </Button>
          {settings.configured && (
            <>
              <Button type="button" variant="outline" onClick={test} disabled={testing}>
                {testing ? (
                  <LoaderCircle className="size-4 animate-spin" />
                ) : (
                  <PlugZap className="size-4" />
                )}
                {t("ai.testConnection")}
              </Button>
              <Button type="button" variant="outline" onClick={sweep} disabled={sweeping}>
                {sweeping ? (
                  <LoaderCircle className="size-4 animate-spin" />
                ) : (
                  <Languages className="size-4" />
                )}
                {t("ai.sweepNow")}
              </Button>
              <Button
                type="button"
                variant="ghost"
                className="text-destructive ms-auto"
                onClick={() => setRemoveOpen(true)}
              >
                <Trash2 className="size-4" />
                {t("ai.remove")}
              </Button>
            </>
          )}
        </div>
        {lastTested && (
          <p className="text-xs text-muted-foreground" suppressHydrationWarning>
            {t("ai.lastTested", { date: lastTested })}
          </p>
        )}
      </form>
      <ConfirmDialog
        open={removeOpen}
        onOpenChange={setRemoveOpen}
        title={t("ai.remove")}
        description={t("ai.removeConfirm")}
        dismissLabel={t("common.cancel")}
        confirmLabel={t("ai.remove")}
        pendingLabel={t("common.deleting")}
        onConfirm={remove}
      />
    </section>
  );
}
