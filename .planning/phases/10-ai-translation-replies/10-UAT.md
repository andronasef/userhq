---
status: testing
phase: 10-ai-translation-replies
source: 10-01-SUMMARY.md, 10-02-SUMMARY.md, 10-03-SUMMARY.md, 10-04-SUMMARY.md, 10-05-SUMMARY.md, 10-06-SUMMARY.md, 10-07-SUMMARY.md, 10-08-SUMMARY.md, 10-09-SUMMARY.md, 10-10-SUMMARY.md, 10-11-SUMMARY.md
started: 2026-11-30T16:27:44Z
updated: 2026-11-30T16:27:44Z
---

## Current Test

number: 1
name: Cold Start Smoke Test
expected: |
  Stop the API and web dev servers, then start them again (the new AI_SECRETS_KEY is picked up only on start). The API boots without errors, applies migrations 0028+ and starts the pg-boss "ai-translate" worker. The portal and dashboard load.
awaiting: user response

## Tests

### 1. Cold Start Smoke Test
expected: Restart API and web. API boots cleanly, migrations apply, the ai-translate worker starts, and portal and dashboard load.
result: [pending]

### 2. Live provider settings
expected: Settings → AI with a real OpenAI-compatible provider. Save, then Test connection, and the last-tested time shows. After reload the key field is empty, only the mask (…abcd) shows, and no key appears in the network tab.
result: [pending]

### 3. Live translation display
expected: A German comment and a Hindi post, read as English and Arabic visitors, show in the reader's language with "Translated from German/Hindi · Show original". The toggle restores the original, and the original shows before the job finishes.
result: [pending]

### 4. Edit staleness
expected: After a translated post title is edited, readers in another language see the edited original right away. The new translation appears after the job runs.
result: [pending]

### 5. Admin notice for a language that is not enabled
expected: On an [en, ar] product, a Japanese (or Italian) comment shows admins "Written in Japanese, which is not one of this product's enabled languages." on the dashboard and the portal. Non-admins see no notice.
result: [pending]

### 6. Write with AI
expected: Arabic notes on a Hindi comment produce a Hindi draft in the composer. Nothing posts until Submit, and Cancel restores the composer.
result: [pending]

### 7. Translate with AI (changelog / FAQ / roadmap)
expected: Only empty locale tabs are preselected, and a filled tab asks for confirmation before it is overwritten. Drafts fill the chosen tabs only and nothing saves until Save. A published changelog entry does not auto-save after an AI draft.
result: [pending]

### 8. Localized email and push
expected: With the account language set to German, the Mailpit digest and the device push are in German, with the translated post title and comment body.
result: [pending]

### 9. Stored language on a new device
expected: Signing in on a fresh browser with no userhq_locale cookie, as a user whose stored language is French, switches the UI to French and sets the cookie.
result: [pending]

### 10. Multilingual search
expected: Board searches in ja/ar/de find an English post that has translations, and a portal FAQ search in a translated language finds the question.
result: [pending]

## Summary

total: 10
passed: 0
issues: 0
pending: 10
skipped: 0
blocked: 0

## Gaps

