"use client";
import { track } from "../../../lib/analytics";

import * as React from "react";
import { LoaderCircle } from "lucide-react";
import { Button } from "../../../components/ui/button";
import { Alert } from "../../../components/ui/alert";
import {
  GoogleIcon,
  GitHubIcon,
  DiscordIcon,
  AppleIcon,
} from "../../../components/icons/provider-icons";
import { authClient } from "../../../lib/auth-client";
import {
  loginErrorCopy,
  isDisplayableErrorCode,
  type LoginErrorCopy,
} from "../../../lib/login-errors";
import { useI18n } from "@/lib/i18n/context";
import type { SignInProvider } from "@userhq/types";

const PROVIDERS: Record<
  SignInProvider,
  { label: string; Icon: typeof GoogleIcon }
> = {
  google: { label: "Google", Icon: GoogleIcon },
  github: { label: "GitHub", Icon: GitHubIcon },
  discord: { label: "Discord", Icon: DiscordIcon },
  apple: { label: "Apple", Icon: AppleIcon },
};

export interface LoginButtonsProps {
  next: string;
  rawErrorCode: string | null;
  providers: SignInProvider[];
}

export function LoginButtons({
  next,
  rawErrorCode,
  providers,
}: LoginButtonsProps): React.JSX.Element {
  const { t } = useI18n();
  const [pendingProvider, setPendingProvider] =
    React.useState<SignInProvider | null>(null);

  const [activeError, setActiveError] = React.useState<LoginErrorCopy | null>(
    () => (rawErrorCode ? loginErrorCopy(rawErrorCode) : null),
  );

  const [displayedErrorCode, setDisplayedErrorCode] = React.useState<
    string | null
  >(() =>
    rawErrorCode && isDisplayableErrorCode(rawErrorCode) ? rawErrorCode : null,
  );

  const handleSignIn = async (provider: SignInProvider) => {
    track("auth_started", { method: provider, module: "auth" });
    setActiveError(null);
    setDisplayedErrorCode(null);
    setPendingProvider(provider);

    const errorCallbackURL =
      next !== "/" ? `/login?next=${encodeURIComponent(next)}` : "/login";

    try {
      const res = await authClient.signIn.social({
        provider,
        callbackURL: next,
        errorCallbackURL,
      });

      if (res?.error) {
        setPendingProvider(null);
        setActiveError(loginErrorCopy("request_failed"));
        track("auth_failed", {
          method: provider,
          outcome: "request_failed",
          module: "auth",
        });
      }
    } catch {
      setPendingProvider(null);
      setActiveError(loginErrorCopy("request_failed"));
      track("auth_failed", {
        method: provider,
        outcome: "request_failed",
        module: "auth",
      });
    }
  };

  return (
    <div className="flex flex-col gap-4 w-full">
      {activeError && (
        <Alert variant="destructive" title={activeError.title}>
          <div>{activeError.body}</div>
          {displayedErrorCode && (
            <div className="text-muted-foreground mt-1 text-sm">
              {t("auth.errorCode", { code: displayedErrorCode })}
            </div>
          )}
        </Alert>
      )}

      <div className="flex flex-col gap-2 w-full">
        {providers.map((provider) => {
          const { label, Icon } = PROVIDERS[provider];
          return (
            <Button
              key={provider}
              variant="outline"
              size="lg"
              className="w-full"
              disabled={Boolean(pendingProvider)}
              onClick={() => handleSignIn(provider)}
            >
              {pendingProvider === provider ? (
                <>
                  <LoaderCircle
                    className="size-4 animate-spin shrink-0"
                    aria-hidden="true"
                  />
                  <span>{t("auth.redirectingTo", { provider: label })}</span>
                </>
              ) : (
                <>
                  <Icon className="size-4 shrink-0" />
                  <span>{t("auth.continueWith", { provider: label })}</span>
                </>
              )}
            </Button>
          );
        })}
      </div>
    </div>
  );
}
