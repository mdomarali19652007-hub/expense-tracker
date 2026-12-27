# Tally AI 2.0 — Decision Register

**Status:** Questionnaire completed  
**Decisions:** 55 / 55  
**Purpose:** Product requirements and implementation reference

---

## 1. Core AI Identity and Architecture

### Q1. AI's primary purpose

**C — Full App Assistant**

- Full assistance across the entire Tally application.
- Manage finances, navigate features, answer questions and perform permitted actions.

### Q2. Level of app control

**B — Complete control with protected operations**

- Access all approved app areas and features.
- Sensitive operations require additional verification or manual handling.

### Q3. Approval policy

**B — Balanced control**

- Reading, searching and navigation require no approval.
- Financial changes require one final approval card.
- Sensitive operations require extra confirmation or manual handling.

### Q4. AI architecture

**B — Hybrid AI**

- Cloud AI handles reasoning and complex tasks.
- Local logic handles calculations, validation and execution.
- Financial calculations must not depend on an LLM's arithmetic.

### Q5. AI provider and model direction

- ChatGPT account connection as the first-choice provider.
- Gemini as the first fallback.
- OpenRouter as the additional fallback.
- Use capable models suitable for reasoning, tool use and financial assistance.
- Prioritize free access.

**Important:** Actual model availability, integration eligibility and free-tier limits must be verified before implementation.

---

## 2. Memory and Context

### Q6. AI memory

**B — Persistent memory**

- Memory survives app restarts.
- AI can retain useful context between conversations.

### Q7. Memory storage

**A — On-device only**

- Store AI memory locally.
- Do not use cloud storage for persistent AI memory.

### Q8. Conversation memory

**B — Smart summaries**

- Store useful conversation summaries.
- Avoid permanently storing the entire conversation history.

### Q9. Memory management

**C — Automatic memory with user control**

- AI automatically manages useful memories.
- Users can view, edit, delete or disable memory.

---

## 3. Tools, Reasoning and Financial Data

### Q10. App tool access

**B — Smart tool selection**

- Use an approved catalog of app tools.
- Select the appropriate tool for each task.
- No unrestricted database access.

### Q11. Task autonomy

**C if feasible and free; otherwise B**

- Target autonomous multi-step planning and execution.
- Respect permissions, approval rules and provider limits.
- If full autonomy is not practical, use plan-and-execute with safe read-only actions and final approvals.

### Q12. Handling uncertainty

**C — Balanced intelligence**

- Infer obvious details.
- Identify assumptions.
- Ask questions when a financial action could be incorrect.
- Never invent financial facts.

### Q13. Financial data access

**A — Limited access**

- Access recent or explicitly mentioned financial information.
- Avoid unnecessarily loading the entire financial history.

### Q14. Older financial records

**A — Ask first**

- Ask before retrieving older records.
- Retrieve only the requested date range.

### Q15. Cloud privacy

**A — Automatic privacy protection**

- Minimize information sent to cloud providers.
- Redact or anonymize data where possible.
- Perform calculations locally.
- Send only the information needed for the task.

---

## 4. Financial Actions and Recovery

### Q16. Transaction approval experience

**Keep the existing approval-card experience**

- Preserve the current approval-card interface.
- Resolve missing information and other blockers first.
- Show the final approval card only when the proposal is complete.
- Never present incomplete proposals as ready for approval.

### Q17. Transaction corrections

**C — Undo + manual correction**

- Support undo for AI-performed actions.
- Allow manual corrections.
- Preserve the ability to recover from mistakes.

### Q18. Proactive assistance

**C — Full proactive assistant**

- Financial checkups.
- Spending anomaly detection.
- Budget monitoring.
- Financial suggestions.
- Useful reminders.

### Q19. Notifications

**A + B — AI-managed and user-configurable**

- AI decides when a notification is useful.
- Users control notification categories and frequency.
- Support quiet hours and notification preferences.

### Q20. Financial checkup frequency

**D — Adaptive**

- Adjust checkup frequency based on activity and financial patterns.
- Avoid unnecessary notifications.
- Perform checks when useful.

### Q21. Background activity

**C — Smart background monitoring**

- Use lightweight local checks.
- Call cloud AI only when necessary.
- Respect Android background execution restrictions.

---

## 5. User Experience and Interaction

### Q22. Communication style

**C — Adaptive style**

- Short answers for simple requests.
- Detailed explanations for complex tasks.
- Support English, Bangla and Banglish.

### Q23. Interaction methods

**C — Full interaction system**

- Chat interface.
- Contextual assistance.
- Voice input and response.
- Shortcuts.

### Q24. Voice support

**Text-only for now**

- Implement text interaction first.
- Defer voice features to a later phase.

### Q25. Screen awareness

**B — Smart context**

- Understand the current screen.
- Use relevant visible information.
- Avoid unnecessary access to unrelated screens or data.

### Q26. App knowledge

**C — App expert**

- Explain app features.
- Recommend useful features.
- Provide step-by-step guidance.
- Detect when users are struggling with a workflow.

### Q27. Failure handling

**B — Safe recovery**

- Retry safely.
- Diagnose failures.
- Find alternative safe approaches.
- Verify results.
- Prevent duplicate transactions and actions.

### Q28. Task progress

**B — Live progress**

- Show the current step.
- Display completed and pending steps.
- Identify blockers.
- Show when approval is required.

### Q29. Task interruptions

**C — Smart queue**

- Continue current tasks appropriately.
- Queue new messages sequentially.
- Allow pause, cancel, reorder and priority changes.
- Preserve task state across app restarts.

### Q30. Offline support

**B — Local tools continue**

- Local operations remain available offline.
- Cloud-dependent tasks wait until internet returns.
- Preserve pending task progress.

---

## 6. AI Providers and Usage Limits

### Q31. Primary ChatGPT integration

**A — ChatGPT account connection first**

- Prioritize connecting the user's ChatGPT account.
- Gemini and OpenRouter serve as fallbacks.
- Integration must use an officially supported method.

### Q32. ChatGPT usage exhausted

**A — Automatic fallback**

- Switch to Gemini.
- Then use OpenRouter if needed.
- Never incur paid charges automatically.

### Q33. Provider switching

**A — Automatic switching**

- Route the same task to the next available provider.
- Apply privacy minimization before sending data.
- Inform users when the provider changes.

### Q34. Gemini and OpenRouter access

**B — Tally-managed API access**

- Users do not need to enter their own API keys.
- Manage provider credentials securely on the backend.
- Apply usage quotas and fair-use controls.

### Q35. Exhaustion of all free quotas

**A — Strictly free**

- Never use paid models or charge users.
- Pause cloud AI when free quotas are exhausted.
- Continue local operations.
- Queue cloud-dependent tasks until service becomes available again.

### Q36. Shared provider quotas

**B — Smart fair-use limits**

- Apply per-user usage limits.
- Prevent a small number of users from consuming all shared free capacity.

### Q37. Individual usage limit reached

**B — Queue tasks**

- Queue cloud-dependent tasks.
- Preserve their progress.
- Continue available local work.
- Resume when the user's allowance resets.

---

## 7. Security, Logs and Privacy

### Q38. AI activity log

**B — Complete activity history**

- Store actions, timestamps, results, approvals and provider information.
- Store logs locally.
- Do not store full prompts, responses or receipt images in the activity log.

### Q39. Activity log retention

**D — Keep until user deletes**

- Keep activity history until manually deleted.
- Offer optional automatic cleanup.
- Provide storage limits.
- Preserve entries required for pending Undo operations.

### Q40. Sensitive actions

**B — Explicit confirmation + biometric/PIN verification**

- Require explicit confirmation.
- Use Android biometric authentication where available.
- Provide a secure fallback when biometric authentication is unavailable.

### Q41. Local memory encryption

**B — Additional local encryption**

- Encrypt AI memory, summaries, task state and logs.
- Protect encryption keys using Android Keystore.

### Q42. AI memory in backups

**C — Ask every time**

- Ask whether AI memory should be included in each backup.
- Encrypt memory when included.

### Q43. Provider selection

**C — Automatic by default, with manual control**

- Automatically select the best available provider.
- Allow users to manually select or disable providers.
- Display provider and usage status.
- Never use paid services without permission.

---

## 8. Testing and Quality Assurance

### Q44. Testing approach

**C — Comprehensive testing + simulation**

Testing must cover:

- Hundreds of realistic scenarios.
- Simple, complex and ambiguous transaction descriptions.
- Multi-step tasks.
- Approval and rejection workflows.
- Undo and recovery.
- Duplicate prevention.
- Provider failures and quota exhaustion.
- Offline operation and task recovery.
- Simulated financial datasets.
- Automated regression tests.

The implementation agent should run tests and simulations independently wherever possible.

---

## 9. Dynamic Capabilities and Personalization

### Q45. AI capability updates

**C — Dynamic capabilities**

- Download updated tool definitions and app instructions independently of app releases.
- Verify downloaded updates.
- Allow only approved tools and permissions.
- Check app-version compatibility.
- Reject unsafe or incompatible updates.
- Support rollback if an update causes problems.

### Q46. Supported languages

**English + Bangla + Banglish only**

- Automatically detect the user's language.
- Switch naturally based on how the user communicates.
- No additional languages for now.

### Q47. Personality customization

**A middle point between B and C — Advanced customization with limits**
Users can customize:

- Tone and personality.
- Response length and detail.
- Communication style.
- Custom instructions.
- How proactive or conversational the assistant should be.

Custom instructions cannot override financial safeguards, permissions or security rules.

---

## 10. Additional Financial Intelligence

### Q48. Recurring transactions

**B — Smart**

- Recognize recurring income and expenses.
- Learn frequency and typical amounts.
- Predict upcoming transactions.
- Send configurable reminders.
- Track changes in recurring patterns.
- Do not automatically create or execute payments.

### Q49. Financial goals

**B — Smart**

- Create and track savings goals.
- Recommend realistic saving plans.
- Monitor progress using income and expenses.
- Warn when spending threatens a goal.
- Suggest adjustments when needed.

### Q50. Financial reports

**B — Smart**

- Generate reports on request.
- Explain spending patterns.
- Highlight important changes.
- Identify unusual spending.
- Provide useful financial recommendations.

### Q51. Receipt intelligence

**B — Smart**

- Extract amounts, dates and merchants.
- Identify purchased items.
- Suggest expense categories.
- Match receipts with existing transactions.
- Detect possible duplicate entries.

### Q52. Custom automation

**B — Custom rules**

- Allow users to create their own conditions and actions.
- Support spending alerts.
- Support automatic categorization rules.
- Support bill reminders.
- Support transaction amount thresholds.

### Q53. Multiple users and profiles

**A — Single user for now**

- One financial profile per app installation.
- No shared accounts or multi-user collaboration initially.
- Keep the architecture extensible for future multi-user support.

### Q54. Data export and backups

**B — Smart**

- Export transactions and reports in CSV/PDF.
- Manage local backups.
- Help users restore financial data.
- Explain backup and restore operations.

### Q55. AI mistake handling

**C — Self-correction with protected recovery**

- Detect incorrect actions.
- Automatically reverse mistakes when safe.
- Restore previous states where possible.
- Explain what went wrong.
- Require confirmation before sensitive recovery.
- Keep an audit trail.

---

# 11. Global Requirements and Implementation Constraints

These apply across the entire system, not just individual features.

1. **Zero-cost operation:** No automatic paid API usage or hidden charges.
2. **Local-first financial data:** Keep the user's financial database on-device.
3. **Secure provider access:** Never expose shared API keys inside the APK.
4. **Permission-based tools:** AI can only use approved application tools.
5. **Reliable execution:** Verify the result of every financial action.
6. **No duplicate operations:** Use safe execution and recovery mechanisms.
7. **Transparent AI:** Show progress, provider status, approvals and failures.
8. **User control:** Users can control memory, providers, notifications and personalization.
9. **Android compatibility:** Respect Android permissions and background restrictions.
10. **Backward compatibility:** Dynamic capability updates must not break older supported app versions.
11. **Recoverability:** Maintain sufficient action history to support safe undo and restoration.
12. **Privacy:** Do not send unnecessary financial information to cloud providers.

# 12. Important Items Requiring Technical Verification

The following are decisions or assumptions that must be validated before implementation:

- Whether official ChatGPT account integration is available for Tally's intended distribution model.
- Actual ChatGPT account usage limits and eligibility.
- Current Gemini model IDs, free quotas and terms.
- Current OpenRouter free-model availability and limits.
- Whether provider terms allow the intended processing of financial data.
- Backend architecture for secure API proxying and per-user fair-use limits.
- Android biometric and PIN fallback implementation.
- Secure dynamic tool-update signing, compatibility checks and rollback.
- Background monitoring reliability across Android versions.

**Important distinction:** Selecting a provider does not guarantee free, unlimited or permanent access to it.

---

**Final status:** All 55 questionnaire decisions are recorded. This register is the baseline for the Tally AI 2.0 technical specification and implementation plan. Any future changes should be documented as explicit revisions rather than silently changing these decisions.

---

# 13. Revisions (2026-12-27)

**Status:** Approved on 2026-12-27. The 55 decisions above are kept as the original record.

## Where the app stands

| State | Count | Decisions |
| --- | --- | --- |
| Working | 23 | Q2-4, Q6, Q7, Q9, Q10, Q13-17, Q20, Q22, Q24, Q38-41, Q46, Q47, Q53, Q54 |
| Partly there | 22 | Q1, Q8, Q12, Q18, Q19, Q21, Q23, Q25-30, Q35, Q37, Q44, Q48-52, Q55 |
| Not started | 10 | Q5, Q11, Q31-34, Q36, Q42, Q43, Q45 |

"Working" means the feature exists in the code. Several still need testing on a real phone.

## Suggested changes

| Decision | Change | Why |
| --- | --- | --- |
| Q5, Q31 | Make ChatGPT an optional connection, not the first choice. Build a small Android test first. | The official open-source route is a preview, and its sign-in returns to a local `127.0.0.1` address, which suits computers better than phones. |
| Q5, Q34 | Do not send user data to Gemini's free tier. | Google's terms let it use free-tier content to improve its products, and people may read it. That conflicts with Q15. |
| Q33 | Ask once before using a new provider, then switch automatically. | Users should know which company receives their messages. |
| Q34, Q36 | Start with one small backend and one provider. Add a second only when needed. | Free limits are shared by all users, so more providers do not remove the need for quotas. |
| Q11 | Start with plans of up to three steps and one approval card. | Safer, easier to follow, and uses less of the free allowance. |
| Q30 | Local questions must work with no AI key and no internet. | They are answered on the phone, but the chat currently refuses to send without a key. |
| Q45 | Postpone downloadable capabilities. | Normal app updates already work, and this adds security risk for little user benefit. |
| Q42 | Ask once, remember the answer, and show it on the backup screen. | Asking on every backup becomes tiring. |
| Q28 | Show detailed progress only for tasks with several steps. | Simple requests finish in one or two seconds. |

## New decision: Q56. Guided onboarding

- A friendly Tally guide leads setup using short, prewritten lines stored in the app.
- It works offline, without an AI key, and never waits for a server.
- Order: welcome, name, currency, first expense, optional budget.
- Users can log a first expense before finishing. Every step except currency can be skipped.
- Restore from backup stays on the first screen.
- AI, notifications, app lock and goals are offered later, when they become useful.

## Build order

1. **Trust:** fix message sorting, stuck follow-ups, wrong periods and missing minus signs. Test hundreds of realistic messages.
2. **Easy start:** guided onboarding, and local answers without a key.
3. **No key needed:** a small backend with per-user limits, and shorter prompts so each message costs less.
4. **More helpful:** edit entries by chat, multi-step plans, automatic retry of queued messages, better reminders.
5. **Optional extras:** ChatGPT connection, a second provider, voice.

Each stage ships only after it is tested on a real phone.
