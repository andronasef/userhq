"use client";

import * as React from "react";
import { ArrowDown, ArrowUp, Languages, LoaderCircle, PlugZap, Plus, ShieldCheck, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  AI_MAX_PROVIDERS,
  AiProviderSettingsSchema,
  AiSweepResultSchema,
  AiTestConnectionResultSchema,
  type AiProviderEntry,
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
  ai_provider_limit: "ai.errProviderLimit",
  ai_secrets_key_missing: "ai.secretsKeyMissing",
  ai_secrets_key_invalid: "ai.errSecretsKeyInvalid",
};

/** /api/v1/workspaces/:ws/ai/providers[/:id[/test|/move]] */
export function aiProviderPath(ws: string, id?: string, action?: "test" | "move"): string {
  const base = `/api/v1/workspaces/${ws}/ai/providers`;
  return id ? `${base}/${id}${action ? `/${action}` : ""}` : base;
}

/** Maps a server error code to an ai.* copy key. Raw server messages are never shown. */
export function aiErrorMessageKey(code: string | null | undefined): DictionaryKey {
  return (code && ERROR_KEYS[code]) || "ai.errUnreachable";
}

export interface AiProviderFormProps {
  ws: string;
  initial: AiProviderSettings;
}

interface ProviderCardProps {
  ws: string;
  /** null = a new provider that is not saved yet. */
  entry: AiProviderEntry | null;
  index: number;
  total: number;
  secretsKeyConfigured: boolean;
  onSettings: (next: AiProviderSettings) => void;
  onTested: (id: string, lastTestedAt: string | null) => void;
  onRemove: (id: string) => void;
  onCancel?: () => void;
}

function ProviderCard({
  ws,
  entry,
  index,
  total,
  secretsKeyConfigured,
  onSettings,
  onTested,
  onRemove,
  onCancel,
}: ProviderCardProps): React.JSX.Element {
  const { t, locale } = useI18n();
  const [baseUrl, setBaseUrl] = React.useState(entry?.baseUrl ?? "");
  const [model, setModel] = React.useState(entry?.model ?? "");
  // The key lives only in the DOM input (uncontrolled), never in React state or markup.
  const keyRef = React.useRef<HTMLInputElement>(null);
  const [hasKey, setHasKey] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [testing, setTesting] = React.useState(false);
  const [moving, setMoving] = React.useState(false);

  const errorText = (err: unknown) => t(aiErrorMessageKey(err instanceof ApiClientError ? err.code : null));
  const canSave =
    secretsKeyConfigured && !saving && baseUrl.trim() !== "" && model.trim() !== "" && (entry !== null || hasKey);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSave) return;
    setSaving(true);
    try {
      const apiKey = keyRef.current?.value ?? "";
      const next = await apiFetch(aiProviderPath(ws, entry?.id), {
        method: entry ? "PUT" : "POST",
        body: { baseUrl: baseUrl.trim(), model: model.trim(), ...(apiKey ? { apiKey } : {}) },
        schema: AiProviderSettingsSchema,
      });
      if (keyRef.current) keyRef.current.value = "";
      setHasKey(false);
      onSettings(next);
      toast.success(t("ai.saved"));
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setSaving(false);
    }
  };

  const test = async () => {
    if (!entry) return;
    setTesting(true);
    try {
      const res = await apiFetch(aiProviderPath(ws, entry.id, "test"), {
        method: "POST",
        body: {},
        schema: AiTestConnectionResultSchema,
      });
      onTested(entry.id, res.lastTestedAt);
      if (res.ok) toast.success(t("ai.testOk"));
      else toast.error(t(aiErrorMessageKey(res.code)));
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setTesting(false);
    }
  };

  const move = async (direction: "up" | "down") => {
    if (!entry) return;
    setMoving(true);
    try {
      onSettings(
        await apiFetch(aiProviderPath(ws, entry.id, "move"), {
          method: "POST",
          body: { direction },
          schema: AiProviderSettingsSchema,
        }),
      );
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setMoving(false);
    }
  };

  const lastTested = entry?.lastTestedAt
    ? new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(new Date(entry.lastTestedAt))
    : null;
  const label = index === 0 ? t("ai.primary") : t("ai.backup", { n: index });

  return (
    <form onSubmit={save} className="max-w-xl space-y-4 rounded-md border border-border p-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">{label}</h3>
        {entry && total >= 2 && (
          <div className="flex items-center gap-1">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-8"
              aria-label={t("ai.moveUp")}
              title={t("ai.moveUp")}
              disabled={moving || index === 0}
              onClick={() => move("up")}
            >
              <ArrowUp className="size-4" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-8"
              aria-label={t("ai.moveDown")}
              title={t("ai.moveDown")}
              disabled={moving || index === total - 1}
              onClick={() => move("down")}
            >
              <ArrowDown className="size-4" />
            </Button>
          </div>
        )}
      </div>
      <div className="space-y-4">
        <Field id={`ai-base-url-${entry?.id ?? "new"}`} label={t("ai.baseUrl")}>
          <Input
            type="url"
            dir="ltr"
            placeholder="https://api.openai.com/v1"
            value={baseUrl}
            onChange={(e) => setBaseUrl(e.target.value)}
          />
        </Field>
        <Field id={`ai-model-${entry?.id ?? "new"}`} label={t("ai.model")}>
          <Input dir="ltr" value={model} onChange={(e) => setModel(e.target.value)} />
        </Field>
        <Field
          id={`ai-api-key-${entry?.id ?? "new"}`}
          label={t("ai.apiKey")}
          helper={entry ? t("ai.apiKeyKeep", { mask: entry.apiKeyMask }) : undefined}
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
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" disabled={!canSave}>
          {saving && <LoaderCircle className="size-4 animate-spin" />}
          {t("ai.save")}
        </Button>
        {entry && (
          <>
            <Button type="button" variant="outline" onClick={test} disabled={testing}>
              {testing ? <LoaderCircle className="size-4 animate-spin" /> : <PlugZap className="size-4" />}
              {t("ai.testConnection")}
            </Button>
            <Button
              type="button"
              variant="ghost"
              className="text-destructive ms-auto"
              onClick={() => onRemove(entry.id)}
            >
              <Trash2 className="size-4" />
              {t("ai.remove")}
            </Button>
          </>
        )}
        {!entry && onCancel && (
          <Button type="button" variant="ghost" onClick={onCancel}>
            {t("common.cancel")}
          </Button>
        )}
      </div>
      {lastTested && (
        <p className="text-xs text-muted-foreground" suppressHydrationWarning>
          {t("ai.lastTested", { date: lastTested })}
        </p>
      )}
    </form>
  );
}

export function AiProviderForm({ ws, initial }: AiProviderFormProps): React.JSX.Element {
  const { t } = useI18n();
  const [settings, setSettings] = React.useState(initial);
  const [adding, setAdding] = React.useState(false);
  const [sweeping, setSweeping] = React.useState(false);
  const [removeId, setRemoveId] = React.useState<string | null>(null);

  const count = settings.providers.length;
  const errorText = (err: unknown) => t(aiErrorMessageKey(err instanceof ApiClientError ? err.code : null));

  const sweep = async () => {
    setSweeping(true);
    try {
      const res = await apiFetch(`/api/v1/workspaces/${ws}/ai/sweep`, {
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
    if (!removeId) return;
    const next = await apiFetch(aiProviderPath(ws, removeId), { method: "DELETE", schema: AiProviderSettingsSchema });
    setSettings(next);
    toast.success(t("ai.removed"));
  };

  const onSettings = (next: AiProviderSettings) => {
    setSettings(next);
    setAdding(false);
  };
  const onTested = (id: string, lastTestedAt: string | null) =>
    setSettings((s) => ({
      ...s,
      providers: s.providers.map((p) => (p.id === id ? { ...p, lastTestedAt: lastTestedAt ?? p.lastTestedAt } : p)),
    }));

  return (
    <section className="rounded-lg border border-border bg-card p-6 space-y-6">
      <div className="space-y-1">
        <h2 className="text-base font-semibold leading-tight">{t("ai.providerTitle")}</h2>
        <p className="text-sm text-muted-foreground">{t("ai.providerDesc")}</p>
      </div>
      {!settings.secretsKeyConfigured && <Alert variant="destructive">{t("ai.secretsKeyMissing")}</Alert>}
      <p className="text-sm text-muted-foreground">{t("ai.failoverHint")}</p>
      <div className="space-y-4">
        {settings.providers.map((p, i) => (
          <ProviderCard
            key={p.id}
            ws={ws}
            entry={p}
            index={i}
            total={count}
            secretsKeyConfigured={settings.secretsKeyConfigured}
            onSettings={onSettings}
            onTested={onTested}
            onRemove={setRemoveId}
          />
        ))}
        {(count === 0 || adding) && (
          <ProviderCard
            key="new"
            ws={ws}
            entry={null}
            index={count}
            total={count}
            secretsKeyConfigured={settings.secretsKeyConfigured}
            onSettings={onSettings}
            onTested={onTested}
            onRemove={setRemoveId}
            onCancel={count > 0 ? () => setAdding(false) : undefined}
          />
        )}
      </div>
      {count > 0 && count < AI_MAX_PROVIDERS && !adding && settings.secretsKeyConfigured && (
        <Button type="button" variant="outline" onClick={() => setAdding(true)}>
          <Plus className="size-4" />
          {t("ai.addBackup")}
        </Button>
      )}
      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <ShieldCheck className="size-4 shrink-0" aria-hidden />
        <span>{t("ai.privacyNotice")}</span>
      </p>
      {settings.configured && (
        <Button type="button" variant="outline" onClick={sweep} disabled={sweeping}>
          {sweeping ? <LoaderCircle className="size-4 animate-spin" /> : <Languages className="size-4" />}
          {t("ai.sweepNow")}
        </Button>
      )}
      <ConfirmDialog
        key={removeId ?? "none"}
        open={removeId !== null}
        onOpenChange={(open) => {
          if (!open) setRemoveId(null);
        }}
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
