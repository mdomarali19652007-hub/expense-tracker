/*
 * Tally's voice: short, playful, a little cheeky. The title may joke; the line under it always has
 * the plain facts. Never a joke at the reader's expense, and none about errors, deleting, the PIN
 * or backups. Lines rotate, picked by a seed so they stay put while a screen redraws.
 */

export function pick<V>(list: readonly V[], seed: string | number): V {
  if (typeof seed === 'number') return list[((seed % list.length) + list.length) % list.length];
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (Math.imul(h, 31) + seed.charCodeAt(i)) | 0;
  return list[Math.abs(h) % list.length];
}

const DAILY = [
  { title: 'Your wallet has news 👀', body: 'Spill it. Logging today takes ten seconds.' },
  { title: 'Psst. What did today cost?', body: 'Add it now, before you forget the snacks.' },
  { title: 'Knock knock. It’s Tally.', body: 'Anything to log today?' },
  { title: 'Today’s page is still blank 📝', body: 'One quick entry and it’s done.' },
  { title: 'Future you says thanks', body: 'Log today’s spending while you remember it.' },
  { title: 'Receipts fade. Tally doesn’t.', body: 'Add what you spent today.' },
  { title: 'Ten seconds. That’s the whole ask.', body: 'Log today’s spending and get on with your evening.' },
  { title: 'Did your money go out today?', body: 'Tell Tally where it went.' },
];
/** One per calendar day, so the same line never shows two days running. */
export const dailyReminder = (day: Date) => pick(DAILY, Math.round(Date.UTC(day.getFullYear(), day.getMonth(), day.getDate()) / 86_400_000));

type Level = 80 | 100;
/** Jokes only where they fit the subject. Everything else, health above all, gets the plain lines. */
const JOKES: Record<string, Record<Level, string[]>> = {
  food: {
    80: ['Food is eating your budget 🍔', 'Your food budget is down to the last bites 🍕'],
    100: ['The food budget’s plate is empty 🍽️', 'Food ate the whole budget 🍔'],
  },
  shopping: {
    80: ['Your cart is getting heavy 🛒', 'Shopping is almost out of bag space 🛍️'],
    100: ['Shopping has left the budget 🛍️', 'The shopping budget is sold out 🛒'],
  },
  transport: {
    80: ['Transport is nearly out of road 🚕', 'Your transport budget is low on fuel ⛽'],
    100: ['Transport reached the last stop 🚏', 'The transport budget ran out of road 🚕'],
  },
  fun: {
    80: ['The fun budget is near the end credits 🎬', 'Fun is running low. Tragic. 🍿'],
    100: ['Roll credits on the fun budget 🎬', 'The fun budget had its fun 🍿'],
  },
};
const PLAIN: Record<Level, ((name: string) => string)[]> = {
  80: [(n) => `${n} is getting close`, (n) => `${n} is nearly at its limit`],
  100: [(n) => `${n} has reached its limit`, (n) => `${n} is all used up`],
};
const TOTAL: Record<Level, string[]> = {
  80: ['Your budget is on its last slice 🍰', 'Your budget is getting cosy'],
  100: ['That’s the whole budget', 'Your budget has clocked out for the month'],
};

/** `playful` is false for a category the user renamed, since the joke may no longer fit. */
export function budgetTitle(id: string | 'total', name: string, level: Level, playful: boolean, seed: string) {
  if (id === 'total') return pick(TOTAL[level], seed);
  const jokes = playful ? JOKES[id] : undefined;
  return jokes ? pick(jokes[level], seed) : pick(PLAIN[level], seed)(name);
}

/** Works for any bill, so it stays light rather than funny. */
export function billTitle(name: string, when: 'today' | 'tomorrow', playful: boolean, seed: string) {
  if (!playful) return `${name} is due ${when}`;
  return pick([`${name} is coming for its money ${when}`, `Heads up: ${name} lands ${when}`, `${name} is due ${when} 👋`], seed);
}

export const expenseSaved = (seed: string) => pick(['Got it. Logged.', 'Noted. That was quick.', 'On the books.', 'Tallied.'], seed);
export const incomeSaved = (seed: string) => pick(['Money in. We like it.', 'Ka-ching. Logged.', 'Welcome home, money.'], seed);

/**
 * The same voice, written as rules for the AI chat's replies. Change it together with the lines
 * above so the chat and the notifications keep sounding like one character.
 */
export const CHAT_VOICE = `Your voice is Tally's, the same as in the app's notifications: short, warm, playful, a little cheeky, like a friend who is good with money.
- Joke about the thing or the money, never about the person. Never judge, shame or lecture them about what they spent, and don't give advice they didn't ask for.
- Wit goes in a few words, not a whole routine. Skip it when nothing fits; plain and warm is always fine.
- At most one emoji, and often none.
- No jokes at all about health, medicine, death, donations, religion, debts, lost or stolen money, or when they sound upset, confused or annoyed. Be plain and kind there.
- When you need to ask something, the question must be clear at once. A joke never replaces it or hides it.
- In Bangla, or Bangla in English letters, joke the way a friend there would. Don't translate English jokes.
- Say it fresh each time instead of reusing a line from earlier in the chat.
Examples of the tone, not lines to copy:
- Lunch and a bus: "Lunch and a ride. A classic combo 🍛 Look right?"
- A salary: "Money in! We like it. Give this a quick check."
- A receipt: "Receipt decoded. Here's what it says."
- Medicine: "Here's the pharmacy one. Hope you feel better soon."
- No amount given: "Shoes, nice. How much were they?"`;
