# Tally AI 2.0 — Implementation Status

Last updated: 2026-12-27

This document tracks the first implementation batches for sections 1 through 6 of `tally-ai-2-featurs.md`. The original decision register remains unchanged.

## 1. Core AI Identity and Architecture

### Implemented on top of the existing assistant

- The assistant remains a full-app assistant, using the existing approved app-tool catalog.
- Financial reads and calculations continue to run locally in the app.
- Financial writes continue to use the existing review/approval-card flow.
- The model does not receive the full transaction database, balances, budgets or goal history as conversation context.
- Locally computed financial answers remain redacted from later model conversation history.
- The existing app remains hybrid: cloud AI interprets requests; local code validates, calculates and executes app operations.

### Not yet implemented

- ChatGPT account connection is not active. The app still uses its existing Groq API-key connection.
- Gemini and OpenRouter fallback are not active.
- Automatic provider switching and shared per-user quotas are not active.
- No paid provider usage has been added.

### Why provider integration is pending

A real ChatGPT account connection requires a registered OAuth application, PKCE, a supported callback/deep-link setup and the appropriate app registration. It cannot be replaced by collecting a ChatGPT password or by pretending a regular ChatGPT login is an API key.

Tally-managed Gemini/OpenRouter access requires a backend to securely hold provider credentials, enforce per-user quotas and proxy requests. Putting shared provider secrets in the APK would expose them. This repository does not currently contain that backend or registered OAuth callback configuration.

Do not represent ChatGPT sign-in, Gemini/OpenRouter fallback or zero-cost provider failover as complete until those integrations are implemented and verified.

## 2. Memory and Context

### Implemented

- SQLite schema version 4 adds a dedicated `ai_memories` table.
- Memory content is encrypted with AES-GCM using Expo Crypto.
- The per-install encryption key is stored in system secure storage through Expo SecureStore.
- The assistant can load up to 12 saved memory items when memory is enabled.
- The assistant response schema includes up to three short memory suggestions.
- Automatic suggestions are length-limited, deduplicated and conservatively filtered to reject obvious financial details and sensitive information.
- The app does not persist full chat transcripts as AI memory.
- Settings now include an `aiMemoryEnabled` switch, defaulting to enabled.
- A dedicated AI Memory screen supports viewing, manually adding, editing, deleting and clearing memories.
- Disabling memory prevents the assistant from loading or saving memories; existing memories are retained until the user deletes them.
- A corrupt or unavailable memory key does not overwrite stored ciphertext; memory access fails with an explicit error.
- AI memories are intentionally excluded from existing backups and exports for now. The requested per-backup opt-in flow is still pending.

### Security and product limitations

- Automatic filtering is conservative but is not a perfect semantic privacy classifier. Users should not save passwords, account numbers, secrets or other sensitive information manually.
- TypeScript, lint and Android JavaScript bundling all pass. The AES-GCM round trip still needs a real Android/iOS device test.
- The web preview does not support encrypted AI memory; the screen explains that the feature is available in native builds.

## Verification

- `npx tsc --noEmit`: passed on 2026-12-26.
- `npm run lint`: passed on 2026-12-26.
- `expo install --check`: reports several pre-existing Expo package version mismatches. Those packages were not bulk-updated as part of this feature work.
- No production APK/device validation has been completed yet.

## 3. Tools, Reasoning and Financial Data

### Implemented

- The assistant continues to use the existing approved app-tool catalog; no unrestricted database tool was added.
- Recent requests include only account labels explicitly mentioned by the user, rather than the full account list.
- Cloud-bound chat text now redacts common direct identifiers: email addresses, URLs, Bangladesh mobile numbers and long digit sequences.
- Financial calculations and record searches remain local.
- Normal read actions use a bounded period (current month or last seven days).
- All-time requests, account-balance reads, destructive transaction searches and explicit dates older than 90 days require a separate local-history permission step.
- A destructive transaction request uses a two-step flow: first permit the local search, then separately confirm the exact matching transaction.
- Matching by an explicit date searches that exact local date, rather than widening the request to unrelated dates.
- Incomplete transfers remain editable drafts. The approval button stays disabled until both different accounts are selected.
- Existing read results and approvals stay local; computed financial results are not sent back into later cloud chat context.

### Still limited / pending

- The assistant still returns one structured app action at a time. A persistent multi-step plan queue, pause/reorder/resume and autonomous multi-step execution are not implemented.
- Privacy redaction is a conservative direct-identifier filter, not a full semantic anonymizer. Selected receipt images are still sent to the configured image model as required by the existing receipt workflow; image-level PII redaction is not implemented.
- The 90-day threshold is currently a fixed product default, not user-configurable.
- Manual corrections remain available through the existing editable approval card and transaction editor; a separate AI correction workflow is not implemented.

## 4. Financial Actions and Recovery

### Implemented

- The existing approval-card interaction remains in place.
- Entry cards can be edited before approval; incomplete transfers visibly explain the missing account and cannot be added.
- Existing added transaction cards retain their Undo control.
- AI-performed monthly-budget changes, category-budget changes, goal creation and transaction deletion retain encrypted undo snapshots locally and can be recovered after an app restart.
- Undo restores the previous budget value, removes the just-created goal, or restores a deleted transaction and its linked recurring-rule active state.
- Older-history access and deletion use explicit confirmation steps.
- A local checkup compares the latest seven days against the previous 21-day weekly average and can flag unusually high category spending.
- A second local signal compares month-to-date spending with the expected monthly-budget pace.
- Checkups run on app launch/resume and when loaded transaction data changes; the adaptive cooldown is shorter for higher activity.
- Settings expose a Smart spending checkups toggle and configurable quiet hours.
- Quiet hours defer scheduled daily reminders, bill reminders, budget alerts and smart-checkup notifications until the quiet window ends.

### Android and recovery limitations

- The local checkup does not call a cloud model and does not transmit transaction history.
- The app does not promise continuous background monitoring. Android may suspend the app; these checks run when Tally launches, resumes, or receives in-app data updates.
- The encrypted undo journal is a recovery mechanism, not a durable audit log; chat transcripts are still not persisted.
- Checkup thresholds are heuristic starting points, not financial advice or a complete fraud/anomaly detector.
- Notification delivery remains subject to Android notification permission, OEM battery settings and OS scheduling behavior.

## Verification

- `npx tsc --noEmit`: passed on 2026-12-26.
- `npm run lint`: passed on 2026-12-26 with no warnings.
- `npx expo export --platform android`: passed on 2026-12-26.
- `git diff --check`: passed.
- `expo install --check`: reports several pre-existing Expo package version mismatches. Those packages were not bulk-updated as part of this feature work.
- No production APK or physical Android device validation has been completed.


## 5. User Experience and Interaction

### Implemented
- The assistant prompt adapts its response guidance using a lightweight request-complexity heuristic: direct answers for simple requests and clearer, organized explanations for requests that appear complex.
- Response instructions preserve the user's language and script style across English, Bangla and Banglish.
- The Add menu now passes the originating tab route into AI chat. The assistant receives only the screen name, not screen contents or visible financial values.
- The assistant prompt includes a bounded Tally feature guide for Home, Activity, Budgets, Insights, Accounts, Goals, Recurring, Reports, Settings and Categories. It is instructed not to invent app controls.
- The chat shows request progress stages: preparing, sending and checking.
- Network, service and provider-limit failures are marked retryable. The provider's existing short retry window remains; after a retryable failure, text-only requests can be saved in an encrypted local queue.
- The local queue is stored in SQLite schema version 5, encrypted with the app's existing SecureStore-backed AES-GCM key, ordered by creation time and capped at 10 requests.
- Users can manually retry or remove queued text requests from the AI chat. A successful retry removes that queued item.
- Receipt photos are intentionally not copied into the queue. The chat tells users to retry with the still-attached photo instead.

### Still limited / pending
- The queue is manual and FIFO. It does not automatically resume in the background, pause, reprioritize or reorder tasks. Users can remove a task to cancel it.
- Queued requests preserve the request text, not the previous chat transcript or photo. After an app restart, a queued request is retried as a standalone prompt.
- Screen context is the originating route supplied by the Add menu, not a live read of arbitrary screen contents or the current values shown on a screen.
- Voice input and spoken responses remain deferred; the decision register says text-only for now.
- The complexity classifier is a prompt hint, not a formal complexity model. Real device usability and language-quality testing remains outstanding.

## 6. AI Providers and Usage Limits

### Implemented
- The AI setup screen clearly identifies the current provider as Groq using the user's own API key.
- The setup screen explains that ChatGPT account connection and Gemini/OpenRouter fallback are not configured in this build.
- Retryable service/network/quota failures can be held in the encrypted local text queue for manual retry.
- The app does not add a Tally-managed paid provider API or automatically switch to another provider.

### Not yet implemented
- Official ChatGPT account OAuth connection.
- Gemini or OpenRouter provider integration and automatic provider fallback.
- A Tally-managed backend proxy for provider credentials, fair-use enforcement, per-user quota accounting or server-side scheduling.
- Automatic task resumption when a shared allowance resets.

### Technical prerequisites
- ChatGPT account connection needs a registered OAuth application, PKCE and a supported callback/deep-link configuration.
- Tally-managed provider access needs a trusted backend to keep provider secrets out of the APK and enforce per-user quotas. The user-provided Groq key remains governed by the Groq account's own plan, limits and any applicable charges; the app cannot guarantee a shared free allowance without the backend.

## Verification — Sections 5 and 6
- `npx tsc --noEmit`: passed on 2026-12-26.
- `npm run lint`: passed on 2026-12-26 with no warnings.
- `npx expo export --platform android`: passed on 2026-12-26.
- `git diff --check`: passed. Git printed only working-tree line-ending notices for existing files.
- No physical Android device or production APK test has been completed.


## 7. Security, Logs and Privacy

### Implemented
- SQLite schema version 7 adds a local `ai_activity_logs` table. The v6-to-v7 migration preserves previously encrypted event payloads and removes the earlier plaintext timestamp column.
- AI activity payloads, including their timestamps, are encrypted with the same AES-GCM / SecureStore-protected key used by the existing encrypted AI memory. SQLite stores only a random event ID and an internal sequence number for ordering.
- The activity log stores only allowlisted metadata: event category, operation, status, provider and timestamp. It does not store prompts, replies, merchant names, amounts, account names, transaction IDs or receipt images.
- A runtime allowlist rebuilds log events from the four supported fields before encryption; arbitrary extra fields are discarded and invalid categories, operations, statuses or providers are rejected.
- Activity events are recorded for assistant request start/success/failure, transaction proposals/approval/completion/dismissal/undo, and structured action proposal/approval/completion/failure/undo.
- Settings now link to an AI Activity screen with chronological entries, provider/status labels, paging, clear-all confirmation and automatic-retention choices.
- Retention defaults to `Never` (keep until the user clears it). Optional cleanup choices are 30 days, 90 days and one year.
- The activity log has a 5,000-event cap. Once full, it stops accepting new events rather than silently deleting older ones. Logging failures do not block financial operations.
- AI-requested transaction deletion has an additional identity check after the existing local-history permission and separate final confirmation card. A configured biometric prompt is attempted when enabled and available; the Tally PIN is the fallback. A PIN is required even when biometric verification is unavailable.
- If no Tally PIN exists, deletion is blocked and the user is directed to PIN setup. Five failed PIN attempts trigger a 30-second temporary lockout.
- Transaction-entry approvals use a shared one-shot claim helper to reject duplicate taps for the same approval card.

### Still limited / pending
- The extra biometric/PIN gate currently applies to AI-requested transaction deletion. Other approved AI writes continue to use their existing review/confirmation cards and Undo flow.
- PIN/biometric flows, SecureStore encryption, database migration and log pagination have not yet been tested on a physical Android/iOS device.
- The activity log records outcomes and event metadata, not detailed result content. The separate encrypted Undo journal stores only eligible recovery snapshots.
- The requested per-backup opt-in for AI memory is not implemented. AI memory remains excluded from existing backups/exports; activity logs and queued AI text are also local-only.
- Multi-provider selection/status is not implemented because only the existing user-keyed Groq integration is configured. No Gemini/OpenRouter choices or provider failover are exposed. These depend on the secure backend and OAuth prerequisites listed under phase 6.
- Web preview does not provide encrypted activity history or the sensitive-action biometric/PIN gate; destructive AI deletion is blocked there.

## 8. Testing and Quality Assurance

### Implemented
- Added a repeatable Node built-in test runner command: `npm run test:ai`. It compiles the actual TypeScript business-logic modules into an ignored local `.test-build` directory before running tests.
- Added 53 automated regression tests covering:
  - Expense/income parsing, amount precision, blank titles, category fallback and account defaults.
  - Impossible/future dates, missing/invalid amounts, malformed structured replies and unsupported actions.
  - Multiple entries, transfers with missing/same/different accounts, and non-repeatable transfers.
  - Older-history permission rules, exact-date matching, account/category filters and deletion searches across older local history.
  - Locally calculated monthly summaries, top expenses, account balances and empty goal status.
  - Sensitive-memory suggestion filtering, activity-log allowlisting, invalid event rejection and retention cutoffs.
  - Duplicate approval claims and retryable-vs-invalid-key error classification.
- The regression tests run without a live provider account or network access and exercise the real parser/action modules rather than copies of their logic.

### Still limited / pending
- The 53 tests were the section 8 regression baseline; phases 9–10 expanded the suite to 71. This remains short of the hundreds of scenarios in the full QA requirement.
- The suite does not yet simulate the complete React approval UI, SQLite migration/rollback, SecureStore/AES-GCM round trips, Android Keystore, biometric prompts, app suspension/restart, camera/receipt OCR, live provider quota exhaustion or real network outages.
- Provider failures are covered at the error-classification boundary, not with live Groq/Gemini/OpenRouter integration tests.
- No production APK, physical-device test run, performance benchmark or end-to-end exploratory QA has been completed.

## Verification — Sections 7 and 8
- `npx tsc --noEmit`: passed on 2026-12-26.
- `npm run lint`: passed on 2026-12-26 with no warnings.
- `npm run test:ai`: passed; 53 tests, 0 failures.
- `npx expo export --platform android`: passed on 2026-12-26.
- `git diff --check`: passed. Git printed only working-tree line-ending notices for existing files.
- No physical Android/iOS device or production APK validation has been completed.

## 9. Dynamic Capabilities and Personalization

### Fully implemented

- Settings persist AI tone (`friendly`, `professional`, `casual`), response detail (`brief`, `balanced`, `detailed`), proactivity (`low`, `balanced`, `high`) and custom communication instructions in the existing local `settings` table.
- Invalid saved enum values fall back to defaults. Custom text strips control characters, is capped at 500 characters, and can be cleared from Settings.
- These values are added to the actual Groq system prompt. The prompt labels custom text as untrusted preference data and explicitly preserves security, privacy, local-data access and confirmation rules.
- English, Bangla and Banglish continue to be detected from the user's message and matched without a separate language override.
- AI action identifiers now map to a versioned, locally defined capability registry. The parser accepts only known actions/capabilities and rejects unsupported action identifiers.
- Settings provides the existing-design-system controls for personalization. The assistant reads the current preference values for each prompt.

### Safe local architecture implemented; remote updates blocked

- A local registry declares capability IDs, versions, permissions and compatible app versions. Candidate updates are validated against that fixed allowlist and incompatible versions are rejected.
- No downloaded configuration is evaluated, and remote content cannot register tools or executable functions. The bundled registry is the safe fallback.
- **Remote capability downloads, signature verification, app-release compatibility rollout and remote rollback are not implemented.** The repository has no trusted signing/update service or backend. No simulated remote update path was added.

## 10. Additional Financial Intelligence

### Fully implemented

- **Recurring suggestions:** local transaction history is grouped by title/category/type/account; candidates require at least three stable, consistently spaced entries, stable amounts and conservative bill/subscription heuristics. Suggestions explain the evidence and confidence, do not create rules, and require a confirmation sheet on the existing Recurring screen. Active matches are suppressed.
- **Forecasts:** pure local calculations estimate current-month spending from at least five expenses spanning at least 14 observed days, project the month-end run rate, add active recurring expenses due before month end, and compare against the monthly budget plus rollover. Sparse data returns no forecast; current spending and budget remaining are still shown separately. All projections are labeled estimates, not guarantees.
- **Savings goals:** local analysis shows remaining target, required monthly pace and a recent net-cash-flow affordability estimate when at least two recent months have data. Missing deadlines/history and invalid goal amounts are reported without confident estimates. No goal or transaction is changed.
- **Reports:** existing income/expense reporting remains local and now includes category month-over-month changes and a current-month forecast card with an explicit insufficient-history state.
- **Receipt duplicate hint:** the existing image picker, downscaled JPEG upload, structured extraction and editable approval card are unchanged. The approval card now highlights a possible same-day local transaction match by amount, category/type and similar title. This is only a review hint; it does not reject or merge entries.
- **Restricted automations:** version-1 local rules support keyword-based categorization of future expenses, per-transaction expense thresholds and monthly spending threshold alerts. Settings validates the fixed schemas and limits, the user confirms before enabling, and rules can be paused or deleted. Rules use no executable content or unrestricted database access. Existing recurring rules and the bill-reminder setting continue to provide bill reminders rather than duplicating that system.
- **Mistake recovery:** database schema version 8 adds `ai_undo_journal`. Eligible confirmed budget, goal, deletion and AI-added transaction actions are encrypted with the existing SecureStore-backed AES-GCM key and restored to the assistant after restart. Undo verifies the original result is still present and all persisted fields match the snapshot; multi-transaction removal is atomic and refuses to overwrite changed/newer records. Journal entries are consumed after undo and cleared when data is replaced or a backup is restored. Chat transcripts are still not persisted.
- Existing local calculations, metadata-only AI activity logging, user review cards and receipt confirmation are retained. No complete transaction history or local calculation result is added to Groq chat context.

### Partially implemented

- Recurring recognition is intentionally conservative; sparse data and ordinary repeated purchases are excluded. The assistant's request-based recurring analysis is bounded to recent history. No payment is initiated.
- Forecasts use a simple run-rate projection, not a statistical model; goal affordability uses recorded net cash flow, not a personalized savings optimizer. These are estimates and may not predict future behavior.
- Receipt duplicate detection is a local similarity hint, not authoritative transaction matching. Receipt content still goes to the configured image model; no image-level PII redaction was added.
- Monthly and per-transaction spending alerts plus future auto-categorization are supported. Per-rule custom bill-reminder timing is not; the app reuses existing recurring schedules and reminder controls.
- Undo journal policy and guard behavior have regression coverage, but database migration, SecureStore encryption and app-kill/restart flows have not been exercised on a physical device.

### Blocked by infrastructure

- Signed remote capability delivery and server-side rollback are blocked by the absent signing/update service.
- A trusted provider proxy and official ChatGPT OAuth/Gemini/OpenRouter fallback are blocked by absent backend infrastructure and provider registrations documented above.

### Not implemented

- Voice input/output, autonomous background AI monitoring and persistent multi-step task plans remain deferred.
- Receipt image anonymization and comprehensive item-to-transaction matching are not implemented.
- Automation rules remain local-only fixed-schema features; arbitrary scripts, payment execution and unrestricted database operations are intentionally unsupported.

## Verification — Phases 9 and 10

- `npx tsc --noEmit`: passed.
- `npm run lint`: passed with no warnings.
- `npm run test:ai`: passed; **71 tests**, 0 failures.
- `npx expo export --platform android`: passed; Android bundle exported to `dist` (2,129 modules, 5.5 MB Hermes bundle), with no new bundling warnings.
- `git diff --check`: passed.
- No physical-device, production APK or live provider test was run. Expo's versioned documentation host could not be reached from this environment; no new Expo APIs or dependencies were introduced.
