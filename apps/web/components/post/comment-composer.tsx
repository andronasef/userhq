"use client";
import { startContribution, track } from "@/lib/analytics";

import * as React from "react";
import { LoaderCircle, Sparkles } from "lucide-react";
import {
  AI_REPLY_NOTES_MAX,
  AiReplyResultSchema,
  type PublicComment,
} from "@userhq/types";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/alert";
import { apiFetch, ApiClientError } from "@/lib/api-client";
import { requestPushPrompt } from "@/lib/push";
import { errorCopy } from "@/lib/api-errors";
import { useI18n } from "@/lib/i18n/context";
import { boardApiBase, type BoardVariant } from "@/lib/tenant";
import { aiErrorMessageKey } from "@/components/ai/ai-provider-form";
import { languageName } from "@/components/post/translation";

/** Write with AI posts to the admin route on both surfaces: the admin's session cookie is same-origin (D-13). */
export function aiReplyPath(ws: string, product: string): string {
  return `${boardApiBase("dashboard", ws, product)}/ai/reply`;
}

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
  /** Admin only (viewer.aiReplies): shows Write with AI. */
  aiReplies?: boolean;
  /** Language of the comment being answered, shown as a hint in the Write with AI panel. */
  replyLocale?: string | null;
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
  aiReplies = false,
  replyLocale = null,
}: CommentComposerProps): React.JSX.Element {
  const { t, locale } = useI18n();
  const [body, setBody] = React.useState(initialDraft);
  const [isPending, setIsPending] = React.useState(false);
  const [fieldError, setFieldError] = React.useState<string | null>(null);
  const [alertError, setAlertError] = React.useState<string | null>(null);
  const textareaRef = React.useRef<HTMLTextAreaElement>(null);
  const notesRef = React.useRef<HTMLTextAreaElement>(null);
  const panelId = React.useId();
  const [aiOpen, setAiOpen] = React.useState(false);
  const [notes, setNotes] = React.useState("");
  const [aiPending, setAiPending] = React.useState(false);
  const [aiHint, setAiHint] = React.useState(false);

  React.useEffect(() => {
    if (autoFocus && textareaRef.current) {
      textareaRef.current.focus();
    }
  }, [autoFocus]);

  const handleChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const val = e.target.value;
    setBody(val);
    onDraftChange?.(val);
    if (aiHint) setAiHint(false);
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
    setAiHint(false);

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

  const openAi = () => {
    // Text already in the composer is carried into the notes so generating never discards it.
    if (body.trim()) setNotes(body.slice(0, AI_REPLY_NOTES_MAX));
    setAiOpen(true);
    setTimeout(() => notesRef.current?.focus(), 0);
  };

  // Fills the composer only. Posting stays a separate, explicit submit (D-14).
  const generate = async () => {
    const trimmed = notes.trim();
    if (!trimmed || aiPending) return;
    setAiPending(true);
    setAlertError(null);
    try {
      const result = await apiFetch(aiReplyPath(ws, product), {
        method: "POST",
        body: {
          postNumber,
          ...(parentId ? { parentCommentId: parentId } : {}),
          notes: trimmed,
        },
        schema: AiReplyResultSchema,
      });
      setBody(result.body);
      onDraftChange?.(result.body);
      setAiOpen(false);
      setNotes("");
      setAiHint(true);
      setTimeout(() => {
        const el = textareaRef.current;
        if (!el) return;
        el.focus();
        el.setSelectionRange(el.value.length, el.value.length);
      }, 0);
    } catch (err) {
      setAlertError(
        t(aiErrorMessageKey(err instanceof ApiClientError ? err.code : null)),
      );
    } finally {
      setAiPending(false);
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
        disabled={isPending || aiPending}
        rows={isReply ? 3 : 4}
        aria-invalid={fieldError ? "true" : undefined}
        aria-describedby={fieldError ? `${formId}-error` : undefined}
      />
      {aiHint && (
        <p role="status" className="text-xs text-muted-foreground">
          {t("ai.replyReady")}
        </p>
      )}
      {aiOpen && (
        <div
          id={panelId}
          aria-busy={aiPending}
          className="flex flex-col gap-2 rounded-lg border border-border bg-muted/40 p-4"
        >
          <label
            htmlFor={`${panelId}-notes`}
            className="text-xs font-semibold text-foreground"
          >
            {t("ai.notesLabel")}
          </label>
          <Textarea
            ref={notesRef}
            id={`${panelId}-notes`}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                e.preventDefault();
                void generate();
              }
            }}
            placeholder={t("ai.notesPlaceholder")}
            rows={3}
            maxLength={AI_REPLY_NOTES_MAX}
            dir="auto"
            disabled={aiPending}
          />
          {replyLocale && (
            <p className="text-xs text-muted-foreground">
              {t("ai.replyLanguage", {
                language: languageName(replyLocale, locale),
              })}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setAiOpen(false)}
              disabled={aiPending}
            >
              {t("common.cancel")}
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={() => void generate()}
              disabled={aiPending || !notes.trim()}
            >
              {aiPending ? (
                <>
                  <LoaderCircle
                    className="size-4 animate-spin"
                    aria-hidden="true"
                  />
                  <span>{t("ai.generating")}</span>
                </>
              ) : (
                <>
                  <Sparkles className="size-4" aria-hidden="true" />
                  <span>{t("ai.generate")}</span>
                </>
              )}
            </Button>
          </div>
        </div>
      )}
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
      <div
        className={
          aiReplies
            ? "flex items-center justify-between gap-2"
            : "flex justify-end items-center gap-2"
        }
      >
        {aiReplies && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="text-muted-foreground hover:text-foreground"
            aria-expanded={aiOpen}
            aria-controls={aiOpen ? panelId : undefined}
            onClick={aiOpen ? () => setAiOpen(false) : openAi}
            disabled={isPending || aiPending}
          >
            <Sparkles className="size-4" aria-hidden="true" />
            <span>{t("ai.writeWithAi")}</span>
          </Button>
        )}
        <div className="flex items-center gap-2">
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
      </div>
    </form>
  );
}
