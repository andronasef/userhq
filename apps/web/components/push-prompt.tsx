"use client";

import * as React from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useI18n } from "@/lib/i18n/context";
import { enablePush, getPushStatus, PUSH_PROMPT_EVENT, type PushStatus } from "@/lib/push";

const DISMISS_KEY = "userhq.pushPromptDismissedAt";
const SNOOZE_MS = 3 * 24 * 60 * 60 * 1000;
const AUTO_DELAY_MS = 2500;

function snoozed(): boolean {
  try {
    return Date.now() - Number(localStorage.getItem(DISMISS_KEY) ?? 0) < SNOOZE_MS;
  } catch {
    return false;
  }
}

function snooze(): void {
  try {
    localStorage.setItem(DISMISS_KEY, String(Date.now()));
  } catch {
    /* private mode: prompt again next visit */
  }
}

/**
 * Admin (dashboard): asks shortly after opening the dashboard (snoozed for a few days on "Not now"),
 * and always when requestPushPrompt() fires, e.g. on Follow.
 * Member (portal): asks only after they vote, post or comment, respects the snooze, and never
 * nags a browser that has blocked notifications.
 */
export function PushPrompt({
  audience = "admin",
}: {
  audience?: "admin" | "member";
}): React.JSX.Element | null {
  const member = audience === "member";
  const { t } = useI18n();
  const [status, setStatus] = React.useState<PushStatus | null>(null);
  const [open, setOpen] = React.useState(false);
  const [pending, setPending] = React.useState(false);

  const check = React.useCallback(async (force: boolean) => {
    try {
      const s = await getPushStatus();
      setStatus(s);
      const ask = s === "off" || (s === "denied" && !member);
      if (ask && (force || !snoozed())) setOpen(true);
    } catch (e) {
      console.error("Push status check failed:", e);
    }
  }, []);

  React.useEffect(() => {
    const timer = member ? undefined : window.setTimeout(() => void check(false), AUTO_DELAY_MS);
    const onRequest = () => void check(!member);
    window.addEventListener(PUSH_PROMPT_EVENT, onRequest);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener(PUSH_PROMPT_EVENT, onRequest);
    };
  }, [check, member]);

  const close = () => {
    snooze();
    setOpen(false);
  };

  const enable = async () => {
    setPending(true);
    try {
      const perm = await enablePush();
      if (perm === "granted") {
        toast.success(t("account.pushEnabledSuccess"));
        setOpen(false);
      } else {
        setStatus(perm === "denied" ? "denied" : "off");
        toast.error(t("account.pushPermissionDenied"));
      }
    } catch (e) {
      console.error(e);
      toast.error(t("account.couldNotEnablePush"));
    } finally {
      setPending(false);
    }
  };

  if (!status || status === "on" || status === "unsupported") return null;
  const blocked = status === "denied";

  return (
    <Dialog open={open} onOpenChange={(o) => (o ? setOpen(true) : close())}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("account.pushPromptTitle")}</DialogTitle>
          <DialogDescription>
            {blocked
              ? t("account.pushBlockedAlert")
              : t(member ? "account.pushPromptDescMember" : "account.pushPromptDesc")}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          {blocked ? (
            <Button type="button" onClick={close}>
              {t("account.pushPromptGotIt")}
            </Button>
          ) : (
            <>
              <Button type="button" variant="outline" onClick={close} disabled={pending}>
                {t("account.pushPromptLater")}
              </Button>
              <Button type="button" onClick={() => void enable()} disabled={pending}>
                {t("account.pushEnableBtn")}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
