"use client";

import * as React from "react";
import { toast } from "sonner";
import type { ApiKeyMetadata } from "@userhq/types";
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
import { LogoField, type LogoValue } from "../logo-field";
import { QueryProvider } from "../../lib/query-client";
import { useI18n } from "../../lib/i18n/context";
import { apiFetch } from "../../lib/api-client";
import { errorCopy } from "../../lib/api-errors";

export interface ApiKeyIdentityFieldsProps {
  displayName: string;
  onDisplayNameChange: (v: string) => void;
  avatar: LogoValue | null;
  onAvatarChange: (v: LogoValue | null) => void;
  onPendingChange: (pending: boolean) => void;
  /** The internal key name, used for the placeholder and the avatar fallback. */
  fallbackName: string;
}

/** Public name + picture inputs, shared by the create and edit dialogs. */
export function ApiKeyIdentityFields({
  displayName,
  onDisplayNameChange,
  avatar,
  onAvatarChange,
  onPendingChange,
  fallbackName,
}: ApiKeyIdentityFieldsProps): React.JSX.Element {
  const { t } = useI18n();
  return (
    <>
      <Field
        label={t("apiKeys.displayNameLabel")}
        id="api-key-display-name"
        helper={t("apiKeys.displayNameHelper")}
      >
        <Input
          id="api-key-display-name"
          type="text"
          value={displayName}
          onChange={(e) => onDisplayNameChange(e.target.value)}
          maxLength={100}
          placeholder={fallbackName ? `${fallbackName} (integration)` : undefined}
          data-testid="api-key-display-name-input"
        />
      </Field>
      <div className="space-y-2">
        <span className="text-sm font-medium text-foreground">
          {t("apiKeys.avatarLabel")}
        </span>
        <QueryProvider>
          <LogoField
            name={displayName || fallbackName || "API"}
            value={avatar}
            onChange={onAvatarChange}
            onPendingChange={onPendingChange}
          />
        </QueryProvider>
      </div>
    </>
  );
}

export interface EditApiKeyDialogProps {
  ws: string;
  apiKey: ApiKeyMetadata | null;
  onOpenChange: (open: boolean) => void;
  onSaved: (key: ApiKeyMetadata) => void;
}

/** Mount with a React `key` per api key so state re-initializes from the key. */
export function EditApiKeyDialog({
  ws,
  apiKey,
  onOpenChange,
  onSaved,
}: EditApiKeyDialogProps): React.JSX.Element {
  const { t } = useI18n();
  const [displayName, setDisplayName] = React.useState(apiKey?.displayName ?? "");
  const [avatar, setAvatar] = React.useState<LogoValue | null>(
    apiKey?.avatarUrl ? { id: apiKey.avatarUrl, url: apiKey.avatarUrl } : null,
  );
  const [avatarPending, setAvatarPending] = React.useState(false);
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!apiKey) return;
    setError(null);
    setIsSubmitting(true);
    try {
      const res = await apiFetch<{ key: ApiKeyMetadata }>(
        `/api/v1/workspaces/${ws}/api-keys/${apiKey.id}`,
        {
          method: "PATCH",
          body: {
            displayName: displayName.trim() || null,
            avatarUrl: avatar?.url ?? null,
          },
        },
      );
      onSaved(res.key);
      toast.success(t("apiKeys.identityUpdated"));
      onOpenChange(false);
    } catch (err: any) {
      setError(errorCopy(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={apiKey !== null} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{t("apiKeys.editIdentityTitle")}</DialogTitle>
          <DialogDescription>{t("apiKeys.editIdentityDesc")}</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-5 pt-2">
          {error && <Alert variant="destructive">{error}</Alert>}
          <ApiKeyIdentityFields
            displayName={displayName}
            onDisplayNameChange={setDisplayName}
            avatar={avatar}
            onAvatarChange={setAvatar}
            onPendingChange={setAvatarPending}
            fallbackName={apiKey?.name ?? ""}
          />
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
              disabled={isSubmitting || avatarPending}
              data-testid="save-api-key-identity-btn"
            >
              {isSubmitting ? t("common.saving") : t("common.save")}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
