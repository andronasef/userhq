import { msg } from "../i18n/messages.js";
import { DEFAULT_LOCALE, isRtl, isSupportedLocale } from "@userhq/types";

export interface EmailComment {
  authorName: string;
  isAdmin: boolean;
  body: string;
}

export interface EmailPostSection {
  productName: string;
  postTitle: string;
  postUrl: string;
  muteUrl: string;
  comments: EmailComment[];
  moreCount: number;
}

export interface RenderCommentEmailInput {
  workspaceName: string;
  sections: EmailPostSection[];
  unsubscribeUrl: string;
  /** Recipient language; English when absent or unsupported. */
  locale?: string | null;
}

export function snippet(text: string, max = 200): string {
  const s = text.replace(/\s+/g, " ").trim();
  if (s.length <= max) return s;
  const cut = s.slice(0, max);
  const sp = cut.lastIndexOf(" ");
  return (sp > 0 ? cut.slice(0, sp) : cut) + "…";
}

export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function renderCommentEmail(input: RenderCommentEmailInput): {
  subject: string;
  text: string;
  html: string;
} {
  const { workspaceName, sections, unsubscribeUrl, locale } = input;
  const moreText = (n: number) => msg(locale, n === 1 ? "emailMoreOne" : "emailMoreMany", { count: n });
  const adminLabel = msg(locale, "emailAdmin");

  const subject =
    sections.length === 1
      ? msg(locale, "emailSubjectOne", { title: snippet(sections[0].postTitle, 60) })
      : msg(locale, "emailSubjectMany", { count: sections.length, workspace: workspaceName });

  const introText = msg(locale, "emailIntro", { workspace: workspaceName });
  const footerReasonText = msg(locale, "emailFooterReason");

  // Plain-text part
  const textSections = sections.map((sec) => {
    const lines: string[] = [];
    lines.push(sec.productName.toUpperCase());
    lines.push(`${sec.postTitle}: ${sec.postUrl}`);
    lines.push("");

    for (const c of sec.comments) {
      const author = c.isAdmin ? `${c.authorName} · ${adminLabel}` : c.authorName;
      lines.push(`${author}:`);
      lines.push(snippet(c.body, 200));
      lines.push("");
    }

    if (sec.moreCount > 0) {
      lines.push(moreText(sec.moreCount));
      lines.push("");
    }

    lines.push(`${msg(locale, "emailViewPost")}: ${sec.postUrl}`);
    lines.push(`${msg(locale, "emailMutePost")}: ${sec.muteUrl}`);

    return lines.join("\n");
  });

  const text = [
    introText,
    "",
    textSections.join("\n\n---\n\n"),
    "",
    "---",
    "",
    footerReasonText,
    `${msg(locale, "emailTurnOff")}: ${unsubscribeUrl}`,
  ].join("\n");

  // HTML part
  const htmlSections = sections
    .map((sec) => {
      const commentsHtml = sec.comments
        .map((c) => {
          const authorEscaped = escapeHtml(c.authorName);
          const authorBadge = c.isAdmin
            ? `<span style="font-weight:600;color:#0A0A0A;">${authorEscaped}</span><span style="font-weight:400;color:#525252;"> · ${escapeHtml(adminLabel)}</span>`
            : `<span style="font-weight:600;color:#0A0A0A;">${authorEscaped}</span>`;
          const bodySnippet = escapeHtml(snippet(c.body, 200));

          return `
            <div style="margin-bottom:16px;">
              <div style="font-size:14px;line-height:20px;">
                ${authorBadge}
              </div>
              <div style="font-size:14px;line-height:20px;color:#0A0A0A;margin:4px 0 0 0;">
                ${bodySnippet}
              </div>
            </div>
          `.trim();
        })
        .join("");

      const moreHtml =
        sec.moreCount > 0
          ? `<div style="font-size:14px;color:#525252;margin-bottom:16px;">${escapeHtml(moreText(sec.moreCount))}</div>`
          : "";

      return `
        <div style="border-top:1px solid #E5E5E5;padding:24px 0;">
          <div style="font-size:12px;font-weight:600;color:#525252;text-transform:uppercase;letter-spacing:0.5px;margin-bottom:4px;">
            ${escapeHtml(sec.productName)}
          </div>
          <div style="font-size:16px;font-weight:600;margin-bottom:16px;">
            <a href="${escapeHtml(sec.postUrl)}" style="color:#0A0A0A;text-decoration:none;">
              ${escapeHtml(sec.postTitle)}
            </a>
          </div>
          ${commentsHtml}
          ${moreHtml}
          <div style="font-size:14px;">
            <a href="${escapeHtml(sec.postUrl)}" style="color:#171717;text-decoration:underline;">${escapeHtml(msg(locale, "emailViewPost"))}</a>
            <span style="color:#525252;margin:0 4px;">·</span>
            <a href="${escapeHtml(sec.muteUrl)}" style="color:#171717;text-decoration:underline;">${escapeHtml(msg(locale, "emailMutePost"))}</a>
          </div>
        </div>
      `.trim();
    })
    .join("");

  // English keeps the bare <html> tag so its output is unchanged.
  const lang = isSupportedLocale(locale) && locale !== DEFAULT_LOCALE ? locale : null;
  const htmlAttrs = lang ? ` lang="${lang}"${isRtl(lang) ? ' dir="rtl"' : ""}` : "";

  const html = `
<!DOCTYPE html>
<html${htmlAttrs}>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:24px 0;background-color:#FFFFFF;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0A0A0A;">
  <table align="center" border="0" cellpadding="0" cellspacing="0" width="100%" style="max-width:560px;margin:0 auto;padding:0 24px;">
    <tr>
      <td>
        <div style="font-size:14px;color:#525252;margin-bottom:24px;">
          ${escapeHtml(introText)}
        </div>
        ${htmlSections}
        <div style="border-top:1px solid #E5E5E5;padding-top:24px;margin-top:8px;font-size:12px;color:#525252;line-height:18px;">
          <div>${escapeHtml(footerReasonText)}</div>
          <div style="margin-top:4px;">
            <a href="${escapeHtml(unsubscribeUrl)}" style="color:#525252;text-decoration:underline;">${escapeHtml(msg(locale, "emailTurnOff"))}</a>
          </div>
        </div>
      </td>
    </tr>
  </table>
</body>
</html>
`.trim();

  return { subject, text, html };
}
