---
status: complete
phase: 10-ai-translation-replies
source: 10-01-SUMMARY.md, 10-02-SUMMARY.md, 10-03-SUMMARY.md, 10-04-SUMMARY.md, 10-05-SUMMARY.md, 10-06-SUMMARY.md, 10-07-SUMMARY.md, 10-08-SUMMARY.md, 10-09-SUMMARY.md, 10-10-SUMMARY.md, 10-11-SUMMARY.md
started: 2026-11-30T16:27:44Z
updated: 2026-11-30T17:20:00Z
---

## Current Test

[testing complete]

Run by Claude against the live dev stack. Provider: runcrate.ai `deepseek-ai/DeepSeek-V4.1-Flash`, an OpenAI-compatible reasoning model.

## Tests

### 1. Cold Start Smoke Test
expected: Restart API and web. API boots cleanly, migrations apply, the ai-translate worker starts, and portal and dashboard load.
result: pass

### 2. Live provider settings
expected: Settings → AI with a real OpenAI-compatible provider. Save, then Test connection, and the last-tested time shows. After reload the key field is empty, only the mask (…abcd) shows, and no key appears in the network tab.
result: issue
reported: "Save works, the key field stays empty and only the mask …473a shows. Test connection fails with 'The provider returned an unexpected response.' against a working reasoning model (translations through the same provider succeed). A wrong model id (HTTP 404) is reported as provider_unreachable instead of naming the model."
severity: major

### 3. Live translation display
expected: A German comment and a Hindi post, read as English and Arabic visitors, show in the reader's language with "Translated from German/Hindi · Show original". The toggle restores the original, and the original shows before the job finishes.
result: issue
reported: "Body and labels translate correctly in en and ar, and the toggle works both ways. But the page <title> and the upvote button aria-label still use the untranslated Hindi title."
severity: minor

### 4. Edit staleness
expected: After a translated post title is edited, readers in another language see the edited original right away. The new translation appears after the job runs.
result: pass
note: "An ar reader saw the edited Hindi title immediately, and the new Arabic translation within 25 s."

### 5. Admin notice for a language that is not enabled
expected: On an [en, ar] product, a Japanese (or Italian) comment shows admins "Written in Japanese, which is not one of this product's enabled languages." on the dashboard and the portal. Non-admins see no notice.
result: pass
note: "Tested with Hindi/German. The notice shows for the admin on the portal and on the dashboard post detail; a non-member session sees none."

### 6. Write with AI
expected: Arabic notes on a Hindi comment produce a Hindi draft in the composer. Nothing posts until Submit, and Cancel restores the composer.
result: pass
note: "Arabic notes gave a Hindi draft on the Hindi post and a German draft on the German comment. Drafts fill the composer only; the comment count did not change."

### 7. Translate with AI (changelog / FAQ / roadmap)
expected: Only empty locale tabs are preselected, and a filled tab asks for confirmation before it is overwritten. Drafts fill the chosen tabs only and nothing saves until Save. A published changelog entry does not auto-save after an AI draft.
result: issue
reported: "Preselection, the overwrite confirmation, drafts-only and no auto-save on a published entry all work. But translate-entry fails intermittently with 'The provider returned an unexpected response' (about 4 of 12 calls, short inputs worst). A multi-locale run stops at the first failure after earlier locales are already applied. The confirmation reads 'العربية already have text' (should be 'has' for one language)."
severity: major

### 8. Localized email and push
expected: With the account language set to German, the Mailpit digest and the device push are in German, with the translated post title and comment body.
result: pass
note: "The Mailpit digest is fully German: subject, chrome, the translated post title and the Japanese comment's German translation. Push was not checked (no VAPID keys in dev). Dev needs EMAIL_ENABLED=true for any comment email."

### 9. Stored language on a new device
expected: Signing in on a fresh browser with no userhq_locale cookie, as a user whose stored language is French, switches the UI to French and sets the cookie.
result: issue
reported: "With no cookie the UI is French, and the stored language wins over a German Accept-Language. The label reads 'Traduit de hindi / allemand / japonais', which is ungrammatical French (should be 'Traduit de l'hindi', 'de l'allemand')."
severity: cosmetic

### 10. Multilingual search
expected: Board searches in ja/ar/de find an English post that has translations, and a portal FAQ search in a translated language finds the question.
result: pass
note: "Queries in en/ar/fr/ja/de/hi all find the post. The search column held no stale lexemes after an edit. An Arabic query on the English FAQ finds the translated question."

## Summary

total: 10
passed: 6
issues: 4
pending: 0
skipped: 0
blocked: 0

## Gaps

- truth: "Test connection succeeds against a working OpenAI-compatible provider, including reasoning models; a wrong model id is reported as such"
  status: resolved
  reason: "User reported: Test connection fails with 'The provider returned an unexpected response.' against a working reasoning model. A 404 for a wrong model id is reported as provider_unreachable."
  severity: major
  test: 2
  root_cause: "testConnection sends max_tokens: 1. Reasoning models spend the budget on reasoning tokens and return empty content, which chat() maps to provider_bad_output. chat() maps every non-2xx except 401/403/429 to provider_unreachable, so a 404 model-not-found looks like a network failure."
  artifacts:
    - path: "apps/api/src/ai/ai-provider.service.ts"
      issue: "testConnection maxTokens: 1"
    - path: "apps/api/src/ai/provider-client.ts"
      issue: "404 mapped to provider_unreachable; max_tokens has no reasoning headroom"
  missing:
    - "Reasoning headroom on max_tokens in the shared provider client (all callers)"
    - "Map 404 to a model-not-found code with its own message"
  debug_session: ""
  resolution: "Fixed: reasoning headroom on max_tokens in the shared client (max(visible, 1024), 16k ceiling; a flat +4096 tripped runcrate's free-tier 529 above ~3.3k), and 404 maps to provider_model_not_found (terminal in the queue). 503/529 map to provider_rate_limited. Live: Test connection ok."

- truth: "Translate with AI and every provider call succeed reliably on reasoning models"
  status: resolved
  reason: "User reported: translate-entry fails intermittently with 'The provider returned an unexpected response' (about 4 of 12 calls); a multi-locale run stops after earlier locales are applied."
  severity: major
  test: 7
  root_cause: "max_tokens budgets (translate-entry ceil(chars*1.3/3)+256, reply 1500, translation service per-locale formula) count only visible output. Reasoning tokens consume the cap: failed calls show completionTokens at the cap (294/287, 351) with truncated JSON or empty content."
  artifacts:
    - path: "apps/api/src/ai/provider-client.ts"
      issue: "max_tokens passed through without reasoning headroom"
    - path: "apps/api/src/ai/ai-assist.service.ts"
      issue: "tight max_tokens for short entries"
  missing:
    - "Same fix as test 2: reasoning headroom in the shared client"
  debug_session: ""
  resolution: "Fixed by the same shared-client headroom. Live: 12/12 translate-entry calls succeeded (was 8/12)."

- truth: "A translated post reads fully in the viewer's language, including the page title and upvote label"
  status: resolved
  reason: "User reported: the page <title> and the upvote aria-label use the untranslated source title."
  severity: minor
  test: 3
  root_cause: ""
  artifacts: []
  missing: []
  debug_session: ""
  resolution: "Fixed: generateMetadata title/description, og:title and the VoteButton label use post.translation when present. Live: en reader sees the English title in <title> and the aria-label."

- truth: "AI and translation UI copy is grammatical in every locale"
  status: resolved
  reason: "User reported: 'العربية already have text' (en, singular) and 'Traduit de hindi/allemand' (fr, missing elision)."
  severity: cosmetic
  test: 9
  root_cause: ""
  artifacts: []
  missing: []
  debug_session: ""
  resolution: "Fixed: en overwriteConfirm is now number-neutral ('Text already exists for {languages}.'); fr translatedFrom is now 'Traduit (original : {language})'."
