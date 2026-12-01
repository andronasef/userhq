"use client";

import * as React from "react";
import type { AiUsage, AiUsageFeature } from "@userhq/types";
import { Badge } from "../ui/badge";
import { Table, THead, TBody, TR, TH, TD } from "../ui/table";
import { useI18n } from "../../lib/i18n/context";
import type { DictionaryKey } from "../../lib/i18n";
import { aiErrorMessageKey } from "./ai-provider-form";

const FEATURE_KEYS: Record<AiUsageFeature, DictionaryKey> = {
  translate_post: "ai.usageFeatTranslatePost",
  translate_comment: "ai.usageFeatTranslateComment",
  reply: "ai.usageFeatReply",
  translate_entry: "ai.usageFeatTranslateEntry",
  test: "ai.usageFeatTest",
};

const OUTCOME_KEYS: Record<string, DictionaryKey> = {
  ok: "ai.usageOutcomeOk",
  provider_auth_failed: "ai.usageOutcomeAuth",
  provider_rate_limited: "ai.usageOutcomeRateLimited",
  ai_rate_limited: "ai.usageOutcomeRateLimited",
  provider_unreachable: "ai.usageOutcomeUnreachable",
  provider_model_not_found: "ai.usageOutcomeModelNotFound",
  provider_bad_output: "ai.usageOutcomeBadOutput",
  ai_bad_output: "ai.usageOutcomeBadOutput",
};

export function AiUsageDashboard({ usage }: { usage: AiUsage }): React.JSX.Element {
  const { t, locale } = useI18n();
  const [failuresOnly, setFailuresOnly] = React.useState(false);
  const num = new Intl.NumberFormat(locale, { notation: "compact", maximumFractionDigits: 1 });
  const day = new Intl.DateTimeFormat(locale, { month: "short", day: "numeric", timeZone: "UTC" });
  const time = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" });
  const { totals } = usage;
  const failPct = totals.requests ? Math.round((totals.failed / totals.requests) * 100) : 0;
  const peak = Math.max(1, ...usage.daily.map((d) => d.requests));
  const rows = failuresOnly ? usage.recent.filter((r) => r.outcome !== "ok") : usage.recent;

  const tiles = [
    { label: t("ai.usageRequests"), value: num.format(totals.requests) },
    {
      label: t("ai.usageFailed"),
      value: num.format(totals.failed),
      hint: `${failPct}%`,
      danger: totals.failed > 0,
    },
    { label: t("ai.usageInputTokens"), value: num.format(totals.promptTokens) },
    { label: t("ai.usageOutputTokens"), value: num.format(totals.completionTokens) },
  ];

  return (
    <section className="mt-8 rounded-lg border border-border bg-card p-6 space-y-8">
      <div className="space-y-1">
        <h2 className="text-base font-semibold leading-tight">{t("ai.usageTitle")}</h2>
        <p className="text-sm text-muted-foreground">{t("ai.usageDesc")}</p>
      </div>

      <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        {tiles.map((s) => (
          <div key={s.label} className="rounded-md border border-border p-4">
            <dt className="text-xs text-muted-foreground">{s.label}</dt>
            <dd className="mt-1 flex items-baseline gap-2">
              <span className="text-2xl font-semibold tabular-nums">{s.value}</span>
              {s.hint && (
                <span className={s.danger ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>
                  {s.hint}
                </span>
              )}
            </dd>
          </div>
        ))}
      </dl>

      {totals.requests === 0 ? (
        <p className="text-sm text-muted-foreground">{t("ai.usageEmpty")}</p>
      ) : (
        <>
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold">{t("ai.usageDaily")}</h3>
              <div className="flex items-center gap-4 text-xs text-muted-foreground">
                <span className="flex items-center gap-1.5">
                  <span className="size-2.5 rounded-sm bg-primary" aria-hidden />
                  {t("ai.usageOutcomeOk")}
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="size-2.5 rounded-sm bg-destructive" aria-hidden />
                  {t("ai.usageFailed")}
                </span>
              </div>
            </div>
            <div className="flex h-32 items-end gap-0.5 border-b border-border" role="img" aria-label={t("ai.usageDaily")}>
              {usage.daily.map((d) => {
                const tip = `${day.format(new Date(`${d.date}T00:00:00Z`))}: ${d.requests} · ${t("ai.usageFailed")} ${d.failed} · ${num.format(d.promptTokens + d.completionTokens)} tokens`;
                return (
                  <div key={d.date} title={tip} className="group flex h-full flex-1 flex-col justify-end hover:bg-muted/60">
                    {d.failed > 0 && (
                      <div
                        className="rounded-t-[4px] bg-destructive"
                        style={{ height: `${(d.failed / peak) * 100}%` }}
                      />
                    )}
                    {d.requests - d.failed > 0 && (
                      <div
                        className={`bg-primary ${d.failed > 0 ? "mt-0.5" : "rounded-t-[4px]"}`}
                        style={{ height: `${((d.requests - d.failed) / peak) * 100}%` }}
                      />
                    )}
                  </div>
                );
              })}
            </div>
            <div className="flex justify-between text-xs text-muted-foreground tabular-nums">
              <span>{day.format(new Date(`${usage.daily[0]!.date}T00:00:00Z`))}</span>
              <span>{day.format(new Date(`${usage.daily.at(-1)!.date}T00:00:00Z`))}</span>
            </div>
          </div>

          <div className="space-y-3">
            <h3 className="text-sm font-semibold">{t("ai.usageByFeature")}</h3>
            <Table>
              <THead>
                <TR>
                  <TH>{t("ai.usageColFeature")}</TH>
                  <TH className="text-end">{t("ai.usageRequests")}</TH>
                  <TH className="text-end">{t("ai.usageFailed")}</TH>
                  <TH className="text-end">{t("ai.usageColTokens")}</TH>
                </TR>
              </THead>
              <TBody>
                {usage.byFeature.map((f) => (
                  <TR key={f.feature}>
                    <TD>{t(FEATURE_KEYS[f.feature])}</TD>
                    <TD className="text-end tabular-nums">{num.format(f.requests)}</TD>
                    <TD className={`text-end tabular-nums ${f.failed ? "text-destructive" : ""}`}>
                      {num.format(f.failed)}
                    </TD>
                    <TD className="text-end tabular-nums">
                      {num.format(f.promptTokens + f.completionTokens)}
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </div>

          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold">{t("ai.usageRecent")}</h3>
              <label className="flex items-center gap-2 text-sm text-muted-foreground">
                <input
                  type="checkbox"
                  className="size-4 accent-primary"
                  checked={failuresOnly}
                  onChange={(e) => setFailuresOnly(e.target.checked)}
                />
                {t("ai.usageFailuresOnly")}
              </label>
            </div>
            <Table>
              <THead>
                <TR>
                  <TH>{t("ai.usageColTime")}</TH>
                  <TH>{t("ai.usageColFeature")}</TH>
                  <TH>{t("ai.usageColProduct")}</TH>
                  <TH>{t("ai.usageColProvider")}</TH>
                  <TH>{t("ai.usageColOutcome")}</TH>
                  <TH className="text-end">{t("ai.usageColTokens")}</TH>
                  <TH className="text-end">{t("ai.usageColDuration")}</TH>
                </TR>
              </THead>
              <TBody>
                {rows.map((r) => (
                  <TR key={r.id}>
                    <TD className="whitespace-nowrap text-muted-foreground" suppressHydrationWarning>
                      {time.format(new Date(r.createdAt))}
                    </TD>
                    <TD className="whitespace-nowrap">{t(FEATURE_KEYS[r.feature])}</TD>
                    <TD className="text-muted-foreground">{r.productName ?? "—"}</TD>
                    <TD dir="ltr" className="text-start">
                      <span>{r.provider ?? "—"}</span>
                      <span className="block text-xs text-muted-foreground">{r.model}</span>
                    </TD>
                    <TD>
                      {r.outcome === "ok" ? (
                        <Badge variant="outline">{t("ai.usageOutcomeOk")}</Badge>
                      ) : (
                        <Badge variant="danger" title={t(aiErrorMessageKey(r.outcome))}>
                          {t(OUTCOME_KEYS[r.outcome] ?? "ai.usageOutcomeFailed")}
                        </Badge>
                      )}
                    </TD>
                    <TD className="text-end tabular-nums" title={`${r.promptTokens} in · ${r.completionTokens} out`}>
                      {num.format(r.promptTokens + r.completionTokens)}
                    </TD>
                    <TD className="text-end tabular-nums text-muted-foreground">
                      {(r.durationMs / 1000).toFixed(1)}s
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </div>
        </>
      )}
    </section>
  );
}
