"use client";

import * as React from "react";
import {
  Webhook,
  Plus,
  Send,
  History,
  Trash2,
  Power,
  KeyRound,
  Layers,
} from "lucide-react";
import { toast } from "sonner";
import type {
  WebhookSubscription,
  WebhookSubscriptionWithSecret,
  ProductSummary,
} from "@userhq/types";
import { Button } from "../ui/button";
import { Badge } from "../ui/badge";
import { ConfirmDialog } from "../ui/confirm-dialog";
import { CreateWebhookDialog } from "./create-webhook-dialog";
import { WebhookDeliveriesDialog } from "./webhook-deliveries-dialog";
import { WebhookSecretDialog } from "./webhook-secret-dialog";
import { useI18n } from "../../lib/i18n/context";
import { apiFetch } from "../../lib/api-client";
import { errorCopy } from "../../lib/api-errors";

export interface WorkspaceWebhooksManagerProps {
  ws: string;
  initialSubscriptions: WebhookSubscription[];
  products: ProductSummary[];
}

export function WorkspaceWebhooksManager({
  ws,
  initialSubscriptions,
  products,
}: WorkspaceWebhooksManagerProps): React.JSX.Element {
  const { t } = useI18n();
  const [subscriptions, setSubscriptions] =
    React.useState<WebhookSubscription[]>(initialSubscriptions);
  const [createDialogOpen, setCreateDialogOpen] = React.useState(false);

  // Deliveries modal state
  const [deliveriesTarget, setDeliveriesTarget] =
    React.useState<WebhookSubscription | null>(null);

  // Delete modal state
  const [deleteTarget, setDeleteTarget] =
    React.useState<WebhookSubscription | null>(null);

  // Rotate flow: confirm first, then show the new secret once
  const [rotateTarget, setRotateTarget] =
    React.useState<WebhookSubscription | null>(null);
  const [rotated, setRotated] = React.useState<{
    url: string;
    secret: string;
  } | null>(null);

  // Ping loading state map
  const [pingingMap, setPingingMap] = React.useState<Record<string, boolean>>(
    {},
  );

  const productMap = React.useMemo(() => {
    const map = new Map<string, string>();
    for (const p of products) {
      if (p.id) map.set(p.id, p.name);
    }
    return map;
  }, [products]);

  const handleWebhookCreated = (newSub: WebhookSubscription) => {
    setSubscriptions((prev) => [newSub, ...prev]);
  };

  const handleToggleActive = async (sub: WebhookSubscription) => {
    const updatedStatus = !sub.isActive;
    try {
      await apiFetch<WebhookSubscription>(
        `/api/v1/workspaces/${ws}/webhooks/${sub.id}`,
        {
          method: "PATCH",
          body: { isActive: updatedStatus },
        },
      );

      setSubscriptions((prev) =>
        prev.map((s) =>
          s.id === sub.id ? { ...s, isActive: updatedStatus } : s,
        ),
      );
      toast.success(
        updatedStatus
          ? t("webhooks.activatedToast")
          : t("webhooks.pausedToast"),
      );
    } catch (err: any) {
      toast.error(errorCopy(err));
    }
  };

  const handleSendPing = async (sub: WebhookSubscription) => {
    try {
      setPingingMap((prev) => ({ ...prev, [sub.id]: true }));
      await apiFetch<{ enqueued: boolean; deliveryId: string }>(
        `/api/v1/workspaces/${ws}/webhooks/${sub.id}/ping`,
        { method: "POST" },
      );
      toast.success(t("webhooks.pingSuccessToast"));
    } catch (err: any) {
      toast.error(errorCopy(err));
    } finally {
      setPingingMap((prev) => ({ ...prev, [sub.id]: false }));
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;

    try {
      await apiFetch(`/api/v1/workspaces/${ws}/webhooks/${deleteTarget.id}`, {
        method: "DELETE",
      });

      setSubscriptions((prev) => prev.filter((s) => s.id !== deleteTarget.id));
      toast.success(t("webhooks.deletedToast"));
    } catch (err: any) {
      toast.error(errorCopy(err));
    } finally {
      setDeleteTarget(null);
    }
  };

  const handleConfirmRotate = async () => {
    if (!rotateTarget) return;
    const res = await apiFetch<WebhookSubscriptionWithSecret>(
      `/api/v1/workspaces/${ws}/webhooks/${rotateTarget.id}/rotate-secret`,
      { method: "POST" },
    );
    setRotated({ url: res.url, secret: res.secret });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-foreground flex items-center gap-2">
            <span>{t("webhooks.title")}</span>
            <Badge variant="neutral" className="text-xs">
              {subscriptions.length}
            </Badge>
          </h2>
          <p className="text-sm text-muted-foreground mt-0.5">
            {t("webhooks.description")}
          </p>
        </div>

        <Button
          onClick={() => setCreateDialogOpen(true)}
          className="gap-2 shrink-0"
          data-testid="create-webhook-btn"
        >
          <Plus className="size-4" aria-hidden="true" />
          <span>{t("webhooks.addWebhook")}</span>
        </Button>
      </div>

      {subscriptions.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border p-12 text-center flex flex-col items-center justify-center gap-3">
          <div className="size-10 rounded-full bg-muted/50 flex items-center justify-center text-muted-foreground">
            <Webhook className="size-5" aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <h3 className="text-sm font-medium text-foreground">
              {t("webhooks.emptyTitle")}
            </h3>
            <p className="text-xs text-muted-foreground max-w-sm">
              {t("webhooks.emptyDesc")}
            </p>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setCreateDialogOpen(true)}
            className="mt-2"
          >
            {t("webhooks.addWebhook")}
          </Button>
        </div>
      ) : (
        <div className="space-y-4">
          {subscriptions.map((sub) => {
            const isPinging = Boolean(pingingMap[sub.id]);

            return (
              <div
                key={sub.id}
                className={`rounded-lg border bg-card p-5 transition-colors ${
                  sub.isActive ? "border-border" : "border-border/60 opacity-80"
                }`}
                data-testid={`webhook-row-${sub.id}`}
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div className="space-y-2 min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-sm font-semibold text-foreground break-all">
                        {sub.url}
                      </span>
                      {sub.isActive ? (
                        <Badge
                          variant="neutral"
                          className="text-xs text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/30"
                        >
                          {t("webhooks.statusActive")}
                        </Badge>
                      ) : (
                        <Badge variant="neutral" className="text-xs">
                          {t("webhooks.statusPaused")}
                        </Badge>
                      )}
                    </div>

                    {sub.description && (
                      <p className="text-xs text-muted-foreground">
                        {sub.description}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      {sub.events.map((ev) => (
                        <Badge
                          key={ev}
                          variant="neutral"
                          className="font-mono text-[11px] px-2 py-0.5 bg-muted/50 text-foreground"
                        >
                          {ev}
                        </Badge>
                      ))}

                      {sub.productRestrictions &&
                      sub.productRestrictions.length > 0 ? (
                        sub.productRestrictions.map((prodId) => (
                          <Badge
                            key={prodId}
                            variant="outline"
                            className="text-[11px] px-2 py-0.5 gap-1"
                          >
                            <Layers className="size-3" />
                            <span>{productMap.get(prodId) || prodId}</span>
                          </Badge>
                        ))
                      ) : (
                        <Badge
                          variant="neutral"
                          className="text-[11px] px-2 py-0.5 text-muted-foreground"
                        >
                          {t("apiKeys.allProducts")}
                        </Badge>
                      )}
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="flex flex-wrap items-center gap-2 sm:shrink-0 sm:self-start">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleSendPing(sub)}
                      disabled={isPinging}
                      className="gap-1.5 h-8 text-xs"
                      data-testid={`ping-webhook-${sub.id}`}
                    >
                      <Send
                        className={`size-3.5 ${isPinging ? "animate-spin" : ""}`}
                      />
                      <span>{t("webhooks.sendPing")}</span>
                    </Button>

                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setDeliveriesTarget(sub)}
                      className="gap-1.5 h-8 text-xs"
                      data-testid={`deliveries-webhook-${sub.id}`}
                    >
                      <History className="size-3.5" />
                      <span>{t("webhooks.deliveries")}</span>
                    </Button>

                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setRotateTarget(sub)}
                      className="gap-1.5 h-8 text-xs"
                      data-testid={`rotate-webhook-${sub.id}`}
                    >
                      <KeyRound className="size-3.5" />
                      <span>{t("webhooks.rotateSecret")}</span>
                    </Button>

                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => handleToggleActive(sub)}
                      className="h-8 px-2 text-xs"
                      title={
                        sub.isActive
                          ? t("webhooks.pauseWebhook")
                          : t("webhooks.activateWebhook")
                      }
                    >
                      <Power
                        className={`size-4 ${
                          sub.isActive
                            ? "text-emerald-500 hover:text-emerald-600"
                            : "text-muted-foreground hover:text-foreground"
                        }`}
                      />
                    </Button>

                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setDeleteTarget(sub)}
                      className="h-8 px-2 text-xs text-destructive hover:bg-destructive/10"
                      title={t("webhooks.deleteWebhook")}
                      data-testid={`delete-webhook-${sub.id}`}
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create Dialog */}
      <CreateWebhookDialog
        open={createDialogOpen}
        onOpenChange={setCreateDialogOpen}
        ws={ws}
        products={products}
        onWebhookCreated={handleWebhookCreated}
      />

      {/* Deliveries Logs Dialog */}
      <WebhookDeliveriesDialog
        open={Boolean(deliveriesTarget)}
        onOpenChange={(open) => !open && setDeliveriesTarget(null)}
        ws={ws}
        subscription={deliveriesTarget}
      />

      {/* Rotate Confirmation */}
      <ConfirmDialog
        open={Boolean(rotateTarget)}
        onOpenChange={(open) => !open && setRotateTarget(null)}
        title={t("webhooks.rotateDialogTitle")}
        description={
          rotateTarget
            ? `${t("webhooks.secretRotatedWarning")} (${rotateTarget.url})`
            : ""
        }
        dismissLabel={t("common.cancel")}
        confirmLabel={t("webhooks.rotateSecret")}
        confirmVariant="destructive"
        pendingLabel={t("common.saving")}
        onConfirm={handleConfirmRotate}
      />

      {/* One-time secret display */}
      <WebhookSecretDialog
        open={Boolean(rotated)}
        onOpenChange={(open) => !open && setRotated(null)}
        url={rotated?.url ?? ""}
        secret={rotated?.secret ?? ""}
      />

      {/* Delete Confirmation */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title={t("webhooks.deleteDialogTitle")}
        description={
          deleteTarget
            ? `${t("webhooks.deleteDialogDesc")} (${deleteTarget.url})`
            : ""
        }
        dismissLabel={t("common.cancel")}
        confirmLabel={t("common.delete")}
        confirmVariant="destructive"
        pendingLabel={t("common.deleting")}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
