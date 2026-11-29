"use client";
import { startContribution, track } from "@/lib/analytics";

import * as React from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useAnalyticsRouter as useRouter } from "@/lib/analytics-navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { LoaderCircle, Plus } from "lucide-react";
import { toast } from "sonner";
import { z } from "zod";
import {
  CreatePostInputSchema,
  PostCreatedSchema,
  type CreatePostInput,
  type PostCreated,
} from "@userhq/types";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect } from "@/components/ui/native-select";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/alert";
import { apiFetch, ApiClientError } from "@/lib/api-client";
import { requestPushPrompt } from "@/lib/push";
import { errorCopy, FIELD_FOR_CODE } from "@/lib/api-errors";
import { QueryProvider } from "@/lib/query-client";
import { useI18n } from "@/lib/i18n/context";
import {
  postHref,
  portalHref,
  boardApiBase,
  type BoardVariant,
} from "@/lib/tenant";

export interface PostFormDialogProps {
  ws: string;
  product: string;
  variant?: BoardVariant;
  categories?: { id: string; name: string }[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode?: "create" | "edit";
  initial?: {
    number: number;
    title: string;
    description: string | null;
    categoryId: string | null;
    version: number;
    slug?: string;
  };
}

function PostFormDialogInner({
  ws,
  product,
  variant = "portal",
  categories = [],
  open,
  onOpenChange,
  mode = "create",
  initial,
}: PostFormDialogProps): React.JSX.Element {
  const { t } = useI18n();
  const router = useRouter();
  const [alertError, setAlertError] = React.useState<string | null>(null);
  const [isConflict, setIsConflict] = React.useState(false);

  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isDirty },
  } = useForm<z.input<typeof CreatePostInputSchema>, any, CreatePostInput>({
    resolver: zodResolver(CreatePostInputSchema),
    mode: "onTouched",
    defaultValues: {
      title: initial?.title ?? "",
      description: initial?.description ?? null,
      categoryId: initial?.categoryId ?? "",
    },
  });

  React.useEffect(() => {
    if (open) {
      if (mode === "create") startContribution("feedback");
      setAlertError(null);
      setIsConflict(false);
      if (mode === "edit" && initial) {
        reset({
          title: initial.title,
          description: initial.description ?? null,
          categoryId: initial.categoryId ?? "",
        });
      } else {
        reset({
          title: "",
          description: null,
          categoryId: "",
        });
      }
    }
  }, [open, mode, initial, reset]);

  const mutation = useMutation<PostCreated, unknown, CreatePostInput>({
    mutationFn: async (data: CreatePostInput) => {
      if (mode === "edit" && initial) {
        return apiFetch(
          `${boardApiBase(variant, ws, product)}/posts/${initial.number}`,
          {
            method: "PATCH",
            body: {
              title: data.title,
              description: data.description,
              categoryId: data.categoryId || null,
              version: initial.version,
            },
            schema: PostCreatedSchema,
          },
        );
      }
      return apiFetch(
        `/api/v1/portal/${encodeURIComponent(ws)}/${encodeURIComponent(product)}/posts`,
        {
          method: "POST",
          body: data,
          schema: PostCreatedSchema,
        },
      );
    },
    onSuccess: (result) => {
      onOpenChange(false);
      if (mode === "edit") {
        toast.success(t("ui.postUpdated"));
        // Dashboard URLs are keyed by number, so only the portal URL changes with the slug.
        if (
          variant === "portal" &&
          initial?.slug &&
          result.slug !== initial.slug
        ) {
          router.replace(postHref(ws, product, result.number, result.slug));
        } else {
          router.refresh();
        }
      } else {
        router.push(postHref(ws, product, result.number, result.slug));
        toast.success(t("ui.postSubmitted"));
        if (variant === "portal") requestPushPrompt();
      }
    },
    onError: (err: unknown) => {
      if (err instanceof ApiClientError && err.code) {
        if (err.code === "edit_conflict") {
          setIsConflict(true);
          setAlertError(errorCopy(err));
          return;
        }
        const field = FIELD_FOR_CODE[err.code];
        if (field && ["title", "description", "categoryId"].includes(field)) {
          setError(field as "title" | "description" | "categoryId", {
            message: errorCopy(err),
          });
          return;
        }
      }
      setIsConflict(false);
      setAlertError(errorCopy(err as any));
    },
  });

  const onSubmit = (data: CreatePostInput) => {
    setAlertError(null);
    setIsConflict(false);
    if (categories.length > 0 && (!data.categoryId || data.categoryId === "")) {
      setError("categoryId", { message: t("ui.categoryChoose") });
      return;
    }
    mutation.mutate(data);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {mode === "edit" ? t("ui.editPost") : t("ui.newPost")}
          </DialogTitle>
          <DialogDescription>
            {mode === "edit" ? t("ui.editPostDesc") : t("ui.newPostDesc")}
          </DialogDescription>
        </DialogHeader>

        <form
          onSubmit={handleSubmit(onSubmit, () =>
            track("validation_error_shown", {
              action: "feedback",
              outcome: "validation",
            }),
          )}
          className="space-y-4"
        >
          <fieldset disabled={mutation.isPending} className="space-y-4">
            <Field
              id="post-title"
              label={t("entries.titleLabel")}
              error={errors.title?.message}
            >
              <Input
                placeholder={t("ui.titlePlaceholder")}
                {...register("title")}
              />
            </Field>

            {categories.length > 0 && (
              <Field
                id="post-category"
                label={t("board.category")}
                error={errors.categoryId?.message}
              >
                <NativeSelect
                  id="post-category"
                  defaultValue=""
                  {...register("categoryId")}
                >
                  <option value="" disabled>
                    {t("ui.categoryChoose")}
                  </option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </NativeSelect>
              </Field>
            )}

            <Field
              id="post-details"
              label={t("ui.detailsOptional")}
              error={errors.description?.message}
            >
              <Textarea
                placeholder={t("ui.detailsPlaceholder")}
                {...register("description")}
              />
            </Field>

            {alertError && (
              <Alert variant="destructive" className="flex flex-col gap-2">
                <div>{alertError}</div>
                {isConflict && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="w-fit mt-1"
                    onClick={() => {
                      router.refresh();
                    }}
                  >
                    {t("common.reload")}
                  </Button>
                )}
              </Alert>
            )}

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                disabled={mutation.isPending}
              >
                {mode === "edit" ? t("ui.discardChanges") : t("ui.discardPost")}
              </Button>
              <Button
                type="submit"
                disabled={mutation.isPending || (mode === "edit" && !isDirty)}
              >
                {mutation.isPending ? (
                  <>
                    <LoaderCircle className="size-4 animate-spin" />
                    <span>
                      {mode === "edit"
                        ? t("common.saving")
                        : t("ui.submitting")}
                    </span>
                  </>
                ) : mode === "edit" ? (
                  t("ui.savePost")
                ) : (
                  t("ui.submitPost")
                )}
              </Button>
            </DialogFooter>
          </fieldset>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function PostFormDialog(props: PostFormDialogProps): React.JSX.Element {
  return (
    <QueryProvider>
      <PostFormDialogInner {...props} />
    </QueryProvider>
  );
}

export interface NewPostButtonProps {
  ws: string;
  product: string;
  categories?: { id: string; name: string }[];
  signedIn?: boolean;
  defaultOpen?: boolean;
}

export function NewPostButton({
  ws,
  product,
  categories = [],
  signedIn,
  defaultOpen = false,
}: NewPostButtonProps): React.JSX.Element {
  const { t } = useI18n();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [open, setOpen] = React.useState(defaultOpen);

  React.useEffect(() => {
    if (defaultOpen && signedIn) {
      setOpen(true);
    }
  }, [defaultOpen, signedIn]);

  const handleOpenChange = (nextOpen: boolean) => {
    setOpen(nextOpen);
    if (!nextOpen && searchParams?.get("new") === "1") {
      const nextParams = new URLSearchParams(searchParams.toString());
      nextParams.delete("new");
      const qs = nextParams.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname);
    }
  };

  if (!signedIn) {
    const nextUrl = encodeURIComponent(`${portalHref(ws, product)}?new=1`);
    return (
      <Button asChild className="shrink-0">
        <Link
          href={`/login?next=${nextUrl}`}
          onClick={() => startContribution("feedback", true)}
        >
          <Plus className="size-4" />
          <span>{t("ui.newPost")}</span>
        </Link>
      </Button>
    );
  }

  return (
    <>
      <Button onClick={() => setOpen(true)} className="shrink-0">
        <Plus className="size-4" />
        <span>{t("ui.newPost")}</span>
      </Button>
      <PostFormDialog
        ws={ws}
        product={product}
        categories={categories}
        open={open}
        onOpenChange={handleOpenChange}
      />
    </>
  );
}
