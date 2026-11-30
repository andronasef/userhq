"use client";

import * as React from "react";
import Link from "next/link";
import { Info } from "lucide-react";
import { toast } from "sonner";
import { ProductDetailSchema, type ProductAiSwitches, type ProductDetail } from "@userhq/types";
import { useI18n } from "../../../../../lib/i18n/context";
import { apiFetch, type ApiClientError } from "../../../../../lib/api-client";
import { errorCopy } from "../../../../../lib/api-errors";

interface ProductAiFormProps {
  ws: string;
  product: ProductDetail;
  providerConfigured: boolean;
}

export function ProductAiForm({ ws, product, providerConfigured }: ProductAiFormProps) {
  const { t } = useI18n();
  const [values, setValues] = React.useState<ProductAiSwitches>(
    product.ai ?? { translation: true, replies: true },
  );
  const [pending, setPending] = React.useState<Partial<Record<keyof ProductAiSwitches, boolean>>>({});

  const change = async (field: keyof ProductAiSwitches, checked: boolean) => {
    const previous = values[field];
    setValues((v) => ({ ...v, [field]: checked }));
    setPending((p) => ({ ...p, [field]: true }));
    try {
      await apiFetch(`/api/v1/workspaces/${ws}/products/${product.slug}`, {
        method: "PATCH",
        body: { ai: { [field]: checked } },
        schema: ProductDetailSchema,
      });
      toast.success(t("settings.featuresUpdatedToast"));
    } catch (err) {
      setValues((v) => ({ ...v, [field]: previous }));
      toast.error(errorCopy(err as ApiClientError));
    } finally {
      setPending((p) => ({ ...p, [field]: false }));
    }
  };

  const rows: { field: keyof ProductAiSwitches; name: string; desc: string }[] = [
    { field: "translation", name: t("ai.translationToggle"), desc: t("ai.translationToggleDesc") },
    { field: "replies", name: t("ai.repliesToggle"), desc: t("ai.repliesToggleDesc") },
  ];

  return (
    <section id="product-ai" className="border-t border-border pt-8 mt-8 scroll-mt-24 space-y-4">
      <h2 className="text-base font-semibold leading-tight">{t("ai.productTitle")}</h2>
      <p className="text-sm text-muted-foreground">{t("ai.productDesc")}</p>
      <div className="flex flex-col gap-2">
        {rows.map(({ field, name, desc }) => (
          <label
            key={field}
            className="flex min-h-11 items-start gap-4 rounded-lg border border-border bg-card p-4 cursor-pointer has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring"
          >
            <input
              type="checkbox"
              role="switch"
              id={`ai-${field}`}
              aria-labelledby={`ai-${field}-name`}
              aria-describedby={`ai-${field}-desc`}
              className="mt-1 size-4 rounded border-border accent-foreground cursor-pointer"
              checked={values[field]}
              disabled={pending[field] === true}
              onChange={(e) => change(field, e.target.checked)}
            />
            <span className="flex min-w-0 flex-1 flex-col gap-1">
              <span id={`ai-${field}-name`} className="text-sm font-semibold text-foreground">
                {name}
              </span>
              <span id={`ai-${field}-desc`} className="text-sm text-muted-foreground">
                {desc}
              </span>
            </span>
          </label>
        ))}
      </div>
      {!providerConfigured && (
        <p className="flex items-start gap-2 text-sm text-muted-foreground">
          <Info className="size-4 shrink-0 mt-0.5" aria-hidden />
          <Link
            href={`/dashboard/${ws}/settings/ai`}
            className="text-[var(--primary-text)] underline-offset-2 hover:underline"
          >
            {t("ai.errNotConfigured")}
          </Link>
        </p>
      )}
    </section>
  );
}
