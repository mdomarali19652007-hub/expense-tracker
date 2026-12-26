<div align="center">

<img src="assets/logo/tally-logo.svg" width="112" alt="Tally logo: a taka sign that winks and smiles">

# Tally

**The expense tracker you can just talk to.**

Type "lunch 250, bus 40" or send a photo of a receipt. Tally fills in the rest, and you approve it.<br>
Your records stay on your phone. No ads, no account, no subscription.

![Platform: Android](https://img.shields.io/badge/platform-Android-3DDC84?logo=android&logoColor=white)
![Expo SDK 58](https://img.shields.io/badge/Expo-SDK%2058-000020?logo=expo&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

<img src=".github/screenshots/home.png" width="24%" alt="Home: this month's spending, what's left, and the week as a chart">
<img src=".github/screenshots/add.png" width="24%" alt="The plus button opens AI chat, Income and Expense">
<img src=".github/screenshots/budgets.png" width="24%" alt="Budgets: what's left to spend, badges and category limits">
<img src=".github/screenshots/insights.png" width="24%" alt="Insights: money in, money out and top categories">

<sub>Screenshots use the app's built-in sample data.</sub>

</div>

> [!NOTE]
> Tally is still being built and isn't on Google Play yet. For now, you can [build it yourself](#quick-start).

## How it works

1. **Tap +** and pick AI chat, Income or Expense.
2. **Say what happened**, or type the amount on the keypad. The AI chat shows a card with what it understood, and nothing is saved until you approve it.
3. **See where you stand**: what's left this month, which budgets need a look, and where the money went.

## Why Tally

- 🔒 **Private:** your transactions, balances and budgets live in a database on your phone. There is no Tally server.
- 🆓 **Free:** no ads, no subscription, no locked features.
- 📴 **Works offline:** everything except the AI chat works without internet.
- 😄 **Friendly:** reminders with a bit of humour, and never at your expense.
- ৳ **Made with taka in mind:** ৳ is the default, with 19 other currencies to choose from.

## Features

**Tracking**

- 🤖 **AI assistant:** describe one or many entries in your own words, or send a receipt photo. Ask about spending, balances, budgets and goals, search transactions, or open app screens. Budget, goal and delete changes are shown for approval before they happen.
- 💸 **Expenses, income and transfers** between your own accounts
- 🏦 **Accounts and wallets:** cash, bank, card and mobile wallet, each with its own balance
- 🔁 **Recurring entries:** weekly, monthly or yearly
- 🏷️ **Categories you control:** add, edit or delete any of them, and choose where a deleted category's transactions go
- 🔎 **Search and filters** across your whole history

**Budgets and goals**

- 🎯 **A monthly budget plus category limits,** with alerts as you get close
- ↪️ **Carry over** what you didn't spend into the next month
- 🐷 **Savings goals** with deadlines
- 🏅 **Badges** for good habits

**Understanding your money**

- 📊 **Insights:** spending pace, top categories and a money health score
- 📅 **Monthly reports**
- 📄 **Export** to CSV or PDF

**Everyday use**

- 🔐 **App lock** with a PIN or fingerprint
- 🔔 **Bill reminders** and an optional daily nudge
- 💾 **Backup and restore** with a file you keep
- 🌗 **Light and dark themes**

> [!IMPORTANT]
> Backups are manual. Save a backup file from **Settings → Back up data** now and then, and keep it somewhere other than your phone.

## Privacy

Tally contacts outside services only for AI chat and automatic update checks.

| When | What is sent | Where |
|---|---|---|
| You use the AI chat | Your recent chat messages and photos, plus the names of your categories and accounts | [Groq](https://groq.com), which runs the AI |
| Tally checks for app updates | A request for the public release manifest; no account or transaction data | [GitHub Releases](https://github.com/mdomarali19652007-hub/expense-tracker/releases) |
| You use the rest of Tally | Nothing | Nowhere |

Your stored transaction history, balances, budgets and savings goals are never sent. Tally checks GitHub for updates when opened or brought back to the foreground, no more than once every six hours. Answers calculated from local records stay on the phone and are redacted from later AI chat context. The AI chat uses your own free Groq key, which is kept in the phone's secure storage and left out of backups.

## Automatic Android updates

Every successful push build on `master` runs the Android release workflow. It checks the code, builds a signed APK with EAS Build, and publishes `Tally.apk` plus an update manifest as the latest GitHub Release. Tally checks the manifest when opened or resumed and posts a notification when a newer build is available. Open that notification to download the APK inside Tally; Android then shows its normal install confirmation. Updates are never installed silently.

Before enabling the workflow, add an `EXPO_TOKEN` repository Actions secret and configure EAS Android credentials. The signing certificate **must match the certificate used by the Tally APK already installed on each phone**, or Android will reject an in-place update. Keep the existing signing keystore safe.

## Quick start

You need [Node.js](https://nodejs.org), a JDK, the Android SDK, and an Android phone or emulator.

```bash
git clone https://github.com/mdomarali19652007-hub/expense-tracker.git
cd expense-tracker
npm install
npx expo run:android
```

To look around in a browser instead, run `npx expo start --web`. App lock isn't available there.

**To turn on the AI chat:** make a free key at [console.groq.com/keys](https://console.groq.com/keys), then paste it in **Settings → AI chat**.

**To try it with data:** choose **Explore with sample data** during setup.

### Checks

```bash
npx tsc --noEmit
npm run lint
```

## Tech stack

| Part | Built with |
|---|---|
| App | [Expo](https://expo.dev) SDK 58, React Native, TypeScript |
| Screens | Expo Router |
| Storage | SQLite through `expo-sqlite`, and `expo-secure-store` for the PIN and AI key |
| Animation | Reanimated and Gesture Handler |
| AI | Models hosted by Groq, for text and photos |

### Where things are

```text
src/app/         Screens, one file per page
src/components/  Shared parts, such as cards, sheets and charts
src/lib/         Logic: AI chat, budgets, reports, backup, wording
src/state/       Database and app state
src/theme/       Colours and fonts
distribution/    Small page for sharing the APK on your own Wi-Fi
```

## Contributing

Found a bug or have an idea? [Open an issue](https://github.com/mdomarali19652007-hub/expense-tracker/issues). Please don't post real financial details in it.

## License

[MIT](LICENSE)
