"use client";

import * as React from "react";
import { Check, Copy, KeyRound, AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import {
  API_KEY_SCOPES,
  type ApiKeyScope,
  type ApiKeyMetadata,
  type ProductSummary,
} from "@userhq/types";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "../ui/dialog";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Field } from "../ui/field";
import { Alert } from "../ui/alert";
import type { LogoValue } from "../logo-field";
import { ApiKeyIdentityFields } from "./edit-api-key-dialog";
import { useI18n } from "../../lib/i18n/context";
import { apiFetch } from "../../lib/api-client";
import { errorCopy } from "../../lib/api-errors";

export interface CreateApiKeyDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  ws: string;
  products: ProductSummary[];
  onKeyCreated: (key: ApiKeyMetadata) => void;
}

const SCOPE_I18N_KEYS: Record<
  ApiKeyScope,
  { titleKey: any; descKey: any }
> = {
  admin: {
    titleKey: "apiKeys.scopeAdminTitle",
    descKey: "apiKeys.scopeAdminDesc",
  },
  "export:read": {
    titleKey: "apiKeys.scopeExportReadTitle",
    descKey: "apiKeys.scopeExportReadDesc",
  },
  "requests:read": {
    titleKey: "apiKeys.scopeRequestsReadTitle",
    descKey: "apiKeys.scopeRequestsReadDesc",
  },
  "requests:write": {
    titleKey: "apiKeys.scopeRequestsWriteTitle",
    descKey: "apiKeys.scopeRequestsWriteDesc",
  },
  "comments:read": {
    titleKey: "apiKeys.scopeCommentsReadTitle",
    descKey: "apiKeys.scopeCommentsReadDesc",
  },
  "comments:write": {
    titleKey: "apiKeys.scopeCommentsWriteTitle",
    descKey: "apiKeys.scopeCommentsWriteDesc",
  },
  "roadmap:read": {
    titleKey: "apiKeys.scopeRoadmapReadTitle",
    descKey: "apiKeys.scopeRoadmapReadDesc",
  },
  "roadmap:write": {
    titleKey: "apiKeys.scopeRoadmapWriteTitle",
    descKey: "apiKeys.scopeRoadmapWriteDesc",
  },
  "changelog:read": {
    titleKey: "apiKeys.scopeChangelogReadTitle",
    descKey: "apiKeys.scopeChangelogReadDesc",
  },
  "changelog:write": {
    titleKey: "apiKeys.scopeChangelogWriteTitle",
    descKey: "apiKeys.scopeChangelogWriteDesc",
  },
  "webhooks:read": {
    titleKey: "apiKeys.scopeWebhooksReadTitle",
    descKey: "apiKeys.scopeWebhooksReadDesc",
  },
  "webhooks:write": {
    titleKey: "apiKeys.scopeWebhooksWriteTitle",
    descKey: "apiKeys.scopeWebhooksWriteDesc",
  },
  "settings:read": {
    titleKey: "apiKeys.scopeSettingsReadTitle",
    descKey: "apiKeys.scopeSettingsReadDesc",
  },
  "settings:write": {
    titleKey: "apiKeys.scopeSettingsWriteTitle",
    descKey: "apiKeys.scopeSettingsWriteDesc",
  },
  "faq:read": {
    titleKey: "apiKeys.scopeFaqReadTitle",
    descKey: "apiKeys.scopeFaqReadDesc",
  },
  "faq:write": {
    titleKey: "apiKeys.scopeFaqWriteTitle",
    descKey: "apiKeys.scopeFaqWriteDesc",
  },
};

export function CreateApiKeyDialog({
  open,
  onOpenChange,
  ws,
  products,
  onKeyCreated,
}: CreateApiKeyDialogProps): React.JSX.Element {
  const { t } = useI18n();
  const [name, setName] = React.useState("");
  const [displayName, setDisplayName] = React.useState("");
  const [avatar, setAvatar] = React.useState<LogoValue | null>(null);
  const [avatarPending, setAvatarPending] = React.useState(false);
  const [selectedScopes, setSelectedScopes] = React.useState<ApiKeyScope[]>([
    "requests:read",
    "export:read",
  ]);
  const [restrictProducts, setRestrictProducts] = React.useState(false);
  const [selectedProductIds, setSelectedProductIds] = React.useState<string[]>(
    [],
  );
  const [expiresInDays, setExpiresInDays] = React.useState<string>("never");

  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  // Result state: displayed when key is generated
  const [generatedToken, setGeneratedToken] = React.useState<string | null>(
    null,
  );
  const [copied, setCopied] = React.useState(false);

  // Reset state when dialog closes
  React.useEffect(() => {
    if (!open) {
      setName("");
      setDisplayName("");
      setAvatar(null);
      setAvatarPending(false);
      setSelectedScopes(["requests:read", "export:read"]);
      setRestrictProducts(false);
      setSelectedProductIds([]);
      setExpiresInDays("never");
      setError(null);
      setGeneratedToken(null);
      setCopied(false);
    }
  }, [open]);

  const toggleScope = (scope: ApiKeyScope) => {
    if (scope === "admin") {
      if (selectedScopes.includes("admin")) {
        setSelectedScopes(selectedScopes.filter((s) => s !== "admin"));
      } else {
        setSelectedScopes(["admin"]);
      }
      return;
    }

    // Unselect admin if selecting another scope
    const withoutAdmin = selectedScopes.filter((s) => s !== "admin");
    if (withoutAdmin.includes(scope)) {
      setSelectedScopes(withoutAdmin.filter((s) => s !== scope));
    } else {
      setSelectedScopes([...withoutAdmin, scope]);
    }
  };

  const toggleProduct = (productId: string) => {
    if (selectedProductIds.includes(productId)) {
      setSelectedProductIds(
        selectedProductIds.filter((id) => id !== productId),
      );
    } else {
      setSelectedProductIds([...selectedProductIds, productId]);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedName = name.trim();
    if (!trimmedName) {
      setError(t("apiKeys.nameRequired"));
      return;
    }

    if (selectedScopes.length === 0) {
      setError(t("apiKeys.scopeRequired"));
      return;
    }

    if (restrictProducts && selectedProductIds.length === 0) {
      setError(t("apiKeys.productRequired"));
      return;
    }

    setIsSubmitting(true);
    try {
      const payload = {
        name: trimmedName,
        displayName: displayName.trim() || null,
        avatarUrl: avatar?.url ?? null,
        scopes: selectedScopes,
        productRestrictions: restrictProducts ? selectedProductIds : null,
        expiresInDays:
          expiresInDays === "never" ? null : parseInt(expiresInDays, 10),
      };

      const res = await apiFetch<{ key: ApiKeyMetadata; token: string }>(
        `/api/v1/workspaces/${ws}/api-keys`,
        {
          method: "POST",
          body: payload,
        },
      );

      setGeneratedToken(res.token);
      onKeyCreated(res.key);
      toast.success(t("apiKeys.createdTitle"));
    } catch (err: any) {
      setError(errorCopy(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCopy = async () => {
    if (!generatedToken) return;
    try {
      await navigator.clipboard.writeText(generatedToken);
      setCopied(true);
      toast.success(t("apiKeys.tokenCopied"));
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error(t("apiKeys.copyFailed"));
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <KeyRound
              className="size-5 text-[var(--primary-text)]"
              aria-hidden="true"
            />
            <span>
              {generatedToken
                ? t("apiKeys.createdTitle")
                : t("apiKeys.dialogTitle")}
            </span>
          </DialogTitle>
          <DialogDescription>
            {generatedToken
              ? t("apiKeys.createdDesc")
              : t("apiKeys.dialogDesc")}
          </DialogDescription>
        </DialogHeader>

        {generatedToken ? (
          <div className="space-y-6 pt-2">
            <Alert
              variant="neutral"
              className="border-amber-500/30 bg-amber-500/10 text-amber-900 dark:text-amber-200"
            >
              <div className="flex items-start gap-2">
                <AlertTriangle
                  className="size-4 text-amber-600 dark:text-amber-400 mt-0.5 shrink-0"
                  aria-hidden="true"
                />
                <div className="text-xs space-y-1">
                  <p>{t("apiKeys.saveWarning")}</p>
                </div>
              </div>
            </Alert>

            <div className="space-y-2">
              <label
                htmlFor="generated-token-input"
                className="text-xs font-semibold text-muted-foreground uppercase tracking-wider"
              >
                {t("apiKeys.colPrefix")}
              </label>
              <div className="flex items-center gap-2">
                <Input
                  id="generated-token-input"
                  readOnly
                  value={generatedToken}
                  className="font-mono text-xs select-all bg-muted/50"
                  data-testid="generated-api-key-token"
                />
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleCopy}
                  className="shrink-0 gap-1.5"
                  data-testid="copy-api-key-btn"
                >
                  {copied ? (
                    <>
                      <Check
                        className="size-4 text-emerald-500"
                        aria-hidden="true"
                      />
                      <span>{t("common.copied")}</span>
                    </>
                  ) : (
                    <>
                      <Copy className="size-4" aria-hidden="true" />
                      <span>{t("common.copy")}</span>
                    </>
                  )}
                </Button>
              </div>
            </div>

            <div className="rounded-md border border-border p-4 bg-muted/20 text-xs space-y-2">
              <p className="font-semibold text-foreground">
                {t("apiKeys.usingKey")}
              </p>
              <p className="text-muted-foreground">
                {t("apiKeys.authHeaderInstruction")}
              </p>
              <pre className="bg-muted p-2 rounded text-[11px] font-mono overflow-x-auto">
                {`curl -H "Authorization: Bearer ${generatedToken.slice(0, 15)}..." \\\n  https://api.userhq.com/api/v1/workspaces/${ws}/export/feedback`}
              </pre>
            </div>

            <div className="flex justify-end pt-2">
              <Button
                type="button"
                onClick={() => onOpenChange(false)}
                data-testid="api-key-done-btn"
              >
                {t("apiKeys.doneButton")}
              </Button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-5 pt-2">
            {error && <Alert variant="destructive">{error}</Alert>}

            <Field
              label={t("apiKeys.keyNameLabel")}
              id="api-key-name"
              helper={t("apiKeys.keyNameHelper")}
            >
              <Input
                id="api-key-name"
                type="text"
                placeholder="e.g. Zapier Feedback Ingest, CI/CD Exporter"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={100}
                required
                data-testid="api-key-name-input"
              />
            </Field>

            <ApiKeyIdentityFields
              displayName={displayName}
              onDisplayNameChange={setDisplayName}
              avatar={avatar}
              onAvatarChange={setAvatar}
              onPendingChange={setAvatarPending}
              fallbackName={name.trim()}
            />

            <div className="space-y-2">
              <label className="text-sm font-medium text-foreground">
                {t("apiKeys.scopesLabel")}
              </label>
              <p className="text-xs text-muted-foreground">
                {t("apiKeys.scopesHelper")}
              </p>
              <div className="space-y-2 border border-border rounded-md p-3 max-h-56 overflow-y-auto bg-muted/10">
                {API_KEY_SCOPES.map((scope) => {
                  const info = SCOPE_I18N_KEYS[scope];
                  const isChecked = selectedScopes.includes(scope);
                  return (
                    <label
                      key={scope}
                      className="flex items-start gap-2.5 p-1.5 rounded hover:bg-muted/40 cursor-pointer transition-colors"
                    >
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => toggleScope(scope)}
                        className="size-4 mt-0.5 rounded border-border accent-primary cursor-pointer"
                        data-testid={`scope-checkbox-${scope}`}
                      />
                      <div className="flex flex-col text-xs">
                        <span className="font-semibold text-foreground">
                          {t(info.titleKey)}
                        </span>
                        <span className="text-muted-foreground">
                          {t(info.descKey)}
                        </span>
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>

            {products.length > 1 && (
              <div className="space-y-2">
                <label className="text-sm font-medium text-foreground">
                  {t("apiKeys.productScopeLabel")}
                </label>
                <div className="flex items-center gap-4 text-xs">
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="radio"
                      name="product-scope-type"
                      checked={!restrictProducts}
                      onChange={() => setRestrictProducts(false)}
                      className="accent-primary"
                    />
                    <span>{t("apiKeys.allProductsOption")}</span>
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="radio"
                      name="product-scope-type"
                      checked={restrictProducts}
                      onChange={() => setRestrictProducts(true)}
                      className="accent-primary"
                    />
                    <span>{t("apiKeys.restrictProductsOption")}</span>
                  </label>
                </div>

                {restrictProducts && (
                  <div className="space-y-1.5 pl-2 pt-1 border-l-2 border-border">
                    {products.map((p) => {
                      if (!p.id) return null;
                      const prodId = p.id;
                      return (
                        <label
                          key={prodId}
                          className="flex items-center gap-2 text-xs cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={selectedProductIds.includes(prodId)}
                            onChange={() => toggleProduct(prodId)}
                            className="size-3.5 rounded border-border accent-primary"
                          />
                          <span>{p.name}</span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            <Field label={t("apiKeys.expirationLabel")} id="api-key-expiration">
              <select
                id="api-key-expiration"
                value={expiresInDays}
                onChange={(e) => setExpiresInDays(e.target.value)}
                className="w-full h-9 rounded-md border border-border bg-background px-3 py-1 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
              >
                <option value="never">{t("apiKeys.expNever")}</option>
                <option value="30">{t("apiKeys.exp30")}</option>
                <option value="60">{t("apiKeys.exp60")}</option>
                <option value="90">{t("apiKeys.exp90")}</option>
                <option value="365">{t("apiKeys.exp365")}</option>
              </select>
            </Field>

            <div className="flex justify-end gap-3 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                disabled={isSubmitting}
              >
                {t("common.cancel")}
              </Button>
              <Button
                type="submit"
                disabled={isSubmitting || avatarPending || !name.trim()}
                data-testid="submit-create-api-key-btn"
              >
                {isSubmitting
                  ? t("apiKeys.generating")
                  : t("apiKeys.generateKey")}
              </Button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
