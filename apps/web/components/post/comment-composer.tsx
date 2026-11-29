"use client";
import { startContribution, track } from "@/lib/analytics";

import * as React from "react";
import { LoaderCircle } from "lucide-react";
import type { PublicComment } from "@userhq/types";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/alert";
import { apiFetch, ApiClientError } from "@/lib/api-client";
import { requestPushPrompt } from "@/lib/push";
import { errorCopy } from "@/lib/api-errors";
import { useI18n } from "@/lib/i18n/context";
import { boardApiBase, type BoardVariant } from "@/lib/tenant";

export interface CommentComposerProps {
  ws: string;
  product: string;
  variant?: BoardVariant;
  postNumber: number;
  parentId?: string;
  mode?: "comment" | "reply";
  autoFocus?: boolean;
  initialDraft?: string;
  onDraftChange?: (draft: string) => void;
  onSuccess: (comment: PublicComment) => void;
  onCancel?: () => void;
  discardLabel?: string;
}

export function CommentComposer({
  ws,
  product,
  variant = "portal",
  postNumber,
  parentId,
  mode = "comment",
  autoFocus = false,
  initialDraft = "",
  onDraftChange,
  onSuccess,
  onCancel,
  discardLabel,
}: CommentComposerProps): React.JSX.Element {
  const { t } = useI18n();
  const [body, setBody] = React.useState(initialDraft);
  const [isPending, setIsPending] = React.useState(false);
  const [fieldError, setFieldError] = React.useState<string | null>(null);
  const [alertError, setAlertError] = React.useState<string | null>(null);
  const textareaRef = React.useRef<HTMLTextAreaElement>(null);

  React.useEffect(() => {
    if (autoFocus && textareaRef.current) {
      textareaRef.current.focus();
    }
  }, [autoFocus]);

  const handleChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const val = e.target.value;
    setBody(val);
    onDraftChange?.(val);
    if (fieldError) setFieldError(null);
    if (alertError) setAlertError(null);
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (isPending) return;

    startContribution("comment");
    const trimmed = body.trim();
    if (!trimmed) {
      track("validation_error_shown", {
        action: "comment",
        outcome: "validation",
      });
      setFieldError(t("ui.commentRequired"));
      return;
    }
    if (trimmed.length > 5000) {
      track("validation_error_shown", {
        action: "comment",
        outcome: "validation",
      });
      setFieldError(t("ui.commentTooLong"));
      return;
    }

    setIsPending(true);
    setFieldError(null);
    setAlertError(null);

    try {
      const result = await apiFetch<PublicComment>(
        `${boardApiBase(variant, ws, product)}/posts/${postNumber}/comments`,
        {
          method: "POST",
          body: {
            body: trimmed,
            ...(parentId ? { parentId } : {}),
          },
        },
      );

      setBody("");
      onDraftChange?.("");
      onSuccess(result);
      if (variant === "portal") requestPushPrompt();
    } catch (err) {
      if (err instanceof ApiClientError) {
        if (err.code === "comment_required") {
          track("validation_error_shown", {
            action: "comment",
            outcome: "validation",
          });
          setFieldError(t("ui.commentRequired"));
        } else if (err.code === "comment_too_long") {
          track("validation_error_shown", {
            action: "comment",
            outcome: "validation",
          });
          setFieldError(t("ui.commentTooLong"));
        } else {
          setAlertError(errorCopy(err));
        }
      } else {
        setAlertError(
          "Something went wrong on our end. Try again in a moment.",
        );
      }
    } finally {
      setIsPending(false);
    }
  };

  const isReply = mode === "reply";
  const formId = isReply
    ? parentId
      ? `comment-${parentId}`
      : undefined
    : "comment";
  const labelText = isReply ? t("ui.writeAReply") : t("ui.writeAComment");
  const placeholder = isReply
    ? t("ui.writeAReplyPlaceholder")
    : t("ui.addACommentPlaceholder");
  const submitText = isReply ? t("ui.postReply") : t("ui.postComment");

  return (
    <form
      id={formId}
      onSubmit={handleSubmit}
      className="flex flex-col gap-2"
      noValidate
    >
      <label
        htmlFor={formId ? `${formId}-body` : undefined}
        className="sr-only"
      >
        {labelText}
      </label>
      <Textarea
        ref={textareaRef}
        id={formId ? `${formId}-body` : undefined}
        value={body}
        onChange={handleChange}
        onKeyDown={(e) => {
          if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
            e.preventDefault();
            handleSubmit();
          }
        }}
        placeholder={placeholder}
        disabled={isPending}
        rows={isReply ? 3 : 4}
        aria-invalid={fieldError ? "true" : undefined}
        aria-describedby={fieldError ? `${formId}-error` : undefined}
      />
      {fieldError && (
        <p
          id={`${formId}-error`}
          role="alert"
          className="text-xs text-destructive font-medium"
        >
          {fieldError}
        </p>
      )}
      {alertError && (
        <Alert variant="destructive">
          <p>{alertError}</p>
        </Alert>
      )}
      <div className="flex justify-end items-center gap-2">
        {isReply && onCancel && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onCancel}
            disabled={isPending}
          >
            {discardLabel ?? t("ui.discardReply")}
          </Button>
        )}
        <Button
          type="submit"
          variant="default"
          size={isReply ? "sm" : "default"}
          disabled={isPending}
        >
          {isPending ? (
            <>
              <LoaderCircle
                className="size-4 animate-spin"
                aria-hidden="true"
              />
              <span>{t("ui.submitting")}</span>
            </>
          ) : (
            submitText
          )}
        </Button>
      </div>
    </form>
  );
}
