import { AI_PROVIDER_LABEL, PHOTO_MODEL, TEXT_MODEL, wholeWord, type AiAction, type AiContext, type AiActionType, type ChatMessage } from './ai-entry';
import { addDays, addMonthsClamped, periodRange, startOfDay } from './stats';

const DAY_NAMES = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const MAX_RANGE_DAYS = 366;
const MONTH_NAMES: Record<string, number> = {
  january: 0, february: 1, march: 2, april: 3, may: 4, june: 5,
  july: 6, august: 7, september: 8, october: 9, november: 10, december: 11,
};

function blankAction(type: AiActionType, overrides: Partial<AiAction> = {}): AiAction {
  return {
    type,
    screen: null,
    period: 'week',
    query: '',
    account: null,
    category: null,
    amount: null,
    name: '',
    date: null,
    deadline: null,
    startDate: null,
    endDate: null,
    ...overrides,
  };
}

function dayString(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

type DateRequest =
  | { status: 'none' }
  | { status: 'valid'; date: string }
  | { status: 'invalid' | 'ambiguous' };

const MONTH_PATTERN = 'January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec';
/** One calendar date in any form `calendarDateRequest` reads. */
const CALENDAR_DATE = new RegExp(
  `\\b(?:\\d{4}-\\d{2}-\\d{2}|(?:\\d{1,2}\\s+(?:${MONTH_PATTERN})|(?:${MONTH_PATTERN})\\s+\\d{1,2})(?:,?\\s+\\d{4})?|\\d{1,2}[/-]\\d{1,2}(?:[/-]\\d{4})?)\\b`,
  'i',
);
const MONTH_ALIASES: Record<string, number> = {
  january: 0, jan: 0, february: 1, feb: 1, march: 2, mar: 2, april: 3, apr: 3,
  may: 4, june: 5, jun: 5, july: 6, jul: 6, august: 7, aug: 7, september: 8,
  sep: 8, sept: 8, october: 9, oct: 9, november: 10, nov: 10, december: 11, dec: 11,
};

function validDateString(year: number, month: number, day: number): string | null {
  const date = new Date(year, month, day);
  if (date.getFullYear() !== year || date.getMonth() !== month || date.getDate() !== day) return null;
  return dayString(date);
}

function calendarDateRequest(text: string, now: Date): DateRequest {
  const iso = text.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
  if (iso) {
    const date = validDateString(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
    return date ? { status: 'valid', date } : { status: 'invalid' };
  }
  const containsNamedRange = new RegExp(
    `\\b(?:${MONTH_PATTERN})\\s+\\d{1,2}(?:,?\\s+\\d{4})?\\s+(?:to|through|until)\\s+(?:${MONTH_PATTERN})\\s+\\d{1,2}`,
    'i',
  ).test(text);
  if (containsNamedRange) return { status: 'ambiguous' };

  const namedDate = text.match(new RegExp(
    `\\b(?:(\\d{1,2})\\s+(${MONTH_PATTERN})|(${MONTH_PATTERN})\\s+(\\d{1,2}))(?:,?\\s+(\\d{4}))?\\b`,
    'i',
  ));
  if (namedDate) {
    const day = Number(namedDate[1] ?? namedDate[4]);
    const monthName = (namedDate[2] ?? namedDate[3]).toLocaleLowerCase();
    const month = MONTH_ALIASES[monthName];
    const year = Number(namedDate[5] ?? now.getFullYear());
    const date = validDateString(year, month, day);
    return date ? { status: 'valid', date } : { status: 'invalid' };
  }

  const numeric = text.match(/\b(\d{1,2})[/-](\d{1,2})(?:[/-](\d{4}))?\b/);
  if (!numeric) return { status: 'none' };
  const first = Number(numeric[1]);
  const second = Number(numeric[2]);
  const year = Number(numeric[3] ?? now.getFullYear());
  if (first < 1 || first > 31 || second < 1 || second > 31) return { status: 'invalid' };
  if (first <= 12 && second <= 12 && first !== second) return { status: 'ambiguous' };

  // Slash dates follow the app's Bangladesh day/month convention when the order is clear.
  const day = first > 12 ? first : second > 12 ? second : first;
  const month = first > 12 ? second : second > 12 ? first : second;
  const date = validDateString(year, month - 1, day);
  return date ? { status: 'valid', date } : { status: 'invalid' };
}

function requestedDate(text: string, now: Date): DateRequest {
  if (/\byesterday\b/i.test(text)) return { status: 'valid', date: dayString(addDays(startOfDay(now), -1)) };
  if (/\btoday\b/i.test(text)) return { status: 'valid', date: dayString(startOfDay(now)) };
  const weekdayMatch = text.match(/\b(sunday|monday|tuesday|wednesday|thursday|friday|saturday)(?:['’]s)?\b/i);
  if (weekdayMatch) {
    const target = DAY_NAMES.indexOf(weekdayMatch[1].toLowerCase());
    const date = startOfDay(now);
    date.setDate(date.getDate() - ((date.getDay() - target + 7) % 7));
    return { status: 'valid', date: dayString(date) };
  }
  return calendarDateRequest(text, now);
}

const QUESTION = /\b(how much|how many|what|which|show|list|find|total|summary|summari[sz]e|break\s*down|breakdown|tell|see|view)\b|\?\s*$/i;

function dateClarification(text: string, now: Date) {
  const hasFinancialIntent = /\b(spen[dt]|expense|transaction|income|paid|purchase|cost|how much|total)\b/i.test(text);
  if (!hasFinancialIntent || STATEMENT.test(text) || !QUESTION.test(text)) return null;
  if (explicitRange(text) || naturalRange(text, now)) return null;
  const request = requestedDate(text, now);
  if (request.status === 'invalid') return 'I couldn’t read that as a valid calendar date. Please give me a date such as “25 Dec 2026.”';
  if (request.status === 'ambiguous') return 'That date could mean two different days. Please clarify it with a month name, such as “5 June” or “6 May.”';
  if (request.status === 'none' && /\b(?:on|for|dated)\s+\d{1,2}(?:st|nd|rd|th)?\b/i.test(text)) {
    return 'I couldn’t safely determine that date. Please provide it with a month name, such as “25 Dec 2026.”';
  }
  return null;
}

function selectedCategory(text: string, ctx: AiContext) {
  const normalized = text.toLocaleLowerCase();
  return [...ctx.categories]
    .filter((category) => category.kind === 'expense')
    .sort((a, b) => b.label.length - a.label.length)
    .find((category) => {
      const names = [category.label, category.id.replaceAll('_', ' ')];
      return names.some((name) => {
        const escaped = name.toLocaleLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        return new RegExp(`(?:^|\\W)${escaped}(?:$|\\W)`, 'i').test(normalized);
      });
    })?.id ?? null;
}

function explicitRange(text: string) {
  const dates = [...text.matchAll(/\b\d{4}-\d{2}-\d{2}\b/g)].map((match) => match[0]);
  if (dates.length >= 2 && /\b(from|between|to|through|until)\b/i.test(text)) {
    return { startDate: dates[0], endDate: dates[1] };
  }
  return null;
}

function validDate(year: number, month: number, day: number) {
  const date = new Date(year, month, day);
  return date.getFullYear() === year && date.getMonth() === month && date.getDate() === day;
}

const FULL_MONTHS = 'January|February|March|April|May|June|July|August|September|October|November|December';
const NATURAL_RANGE = new RegExp(
  `(?:from\\s+)?(${FULL_MONTHS})\\s+(\\d{1,2})(?:,\\s*(\\d{4}))?\\s*(?:to|through|until|-)\\s*(${FULL_MONTHS})\\s+(\\d{1,2})(?:,\\s*(\\d{4}))?`,
  'i',
);

function naturalRange(text: string, now: Date) {
  if (!/\b(from|between|through|to|until)\b/i.test(text)) return null;
  const match = text.match(NATURAL_RANGE);
  if (!match) return null;
  let [, startMonthText, startDayText, startYearText, endMonthText, endDayText, endYearText] = match;

  const startMonth = MONTH_NAMES[startMonthText.toLocaleLowerCase()];
  const endMonth = MONTH_NAMES[endMonthText.toLocaleLowerCase()];
  const startDay = Number(startDayText);
  const endDay = Number(endDayText);
  if (![startMonth, endMonth, startDay, endDay].every((value) => Number.isInteger(value))) return null;

  let startYear = startYearText ? Number(startYearText) : now.getFullYear();
  let endYear = endYearText ? Number(endYearText) : now.getFullYear();

  if (!startYearText && !endYearText) {
    const startOrdinal = startMonth * 31 + startDay;
    const endOrdinal = endMonth * 31 + endDay;
    if (endOrdinal < startOrdinal) {
      endYear = startYear + 1;
    } else {
      const nowOrdinal = now.getMonth() * 31 + now.getDate();
      // Both endpoints are earlier than today but in a month after today in the
      // calendar. They could mean last year or next year; delegate instead of guessing.
      if (endOrdinal < nowOrdinal
        && (startMonth !== now.getMonth() || endMonth !== now.getMonth())) return null;
    }
  } else if (startYearText && !endYearText) {
    endYear = startYear;
  } else if (!startYearText && endYearText) {
    startYear = endYear;
  }

  if (!validDate(startYear, startMonth, startDay) || !validDate(endYear, endMonth, endDay)) return null;
  if (new Date(startYear, startMonth, startDay).getTime() > new Date(endYear, endMonth, endDay).getTime()) return null;
  return { startDate: `${startYear}-${String(startMonth + 1).padStart(2, '0')}-${String(startDay).padStart(2, '0')}`,
    endDate: `${endYear}-${String(endMonth + 1).padStart(2, '0')}-${String(endDay).padStart(2, '0')}` };
}

type TimeScope = Pick<AiAction, 'period' | 'startDate' | 'endDate' | 'date'>;

const daysScope = (start: Date, end: Date): TimeScope => ({ period: 'month', startDate: dayString(start), endDate: dayString(end), date: null });
const dayScope = (day: Date): TimeScope => ({ period: 'week', startDate: dayString(day), endDate: dayString(day), date: dayString(day) });
const COUNT_WORDS: Record<string, number> = { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, ten: 10, twelve: 12 };

/**
 * Reads the one time period a message names, and returns the message without it. A second period
 * stays in `rest`, so the caller can tell that the question asked for more than it can answer.
 */
function timeScope(text: string, now: Date): { scope: TimeScope | null; rest: string } {
  const today = startOfDay(now);
  const without = (match: RegExpMatchArray) => text.slice(0, match.index) + ' ' + text.slice(match.index! + match[0].length);
  const found = (pattern: RegExp, scope: (match: RegExpMatchArray) => TimeScope | null) => {
    const match = text.match(pattern);
    const value = match && scope(match);
    return match && value ? { scope: value, rest: without(match) } : null;
  };

  const explicit = explicitRange(text);
  if (explicit) {
    return { scope: { period: 'week', ...explicit, date: null }, rest: text.replace(explicit.startDate, ' ').replace(explicit.endDate, ' ') };
  }
  const natural = naturalRange(text, now);

  return (natural && found(NATURAL_RANGE, () => ({ period: 'week', ...natural, date: null })))
    ?? found(/\bday before yesterday\b/i, () => dayScope(addDays(today, -2)))
    ?? found(/\b(\d{1,3})\s+days?\s+ago\b/i, (m) => dayScope(addDays(today, -Number(m[1]))))
    ?? found(/\byesterday(?:['’]s)?\b/i, () => dayScope(addDays(today, -1)))
    ?? found(/\btoday(?:['’]s)?\b/i, () => dayScope(today))
    ?? found(/\b(?:this week|(?:this )?past week|(?:past|last) (?:7|seven) days)\b/i, () => ({ period: 'week', startDate: null, endDate: null, date: null }))
    ?? found(/\b(?:this month|month to date)\b/i, () => ({ period: 'month', startDate: null, endDate: null, date: null }))
    ?? found(/\b(?:all time|ever|entire history)\b/i, () => ({ period: 'all', startDate: null, endDate: null, date: null }))
    ?? found(/\b(?:last|past|previous)\s+(\d{1,3}|two|three|four|five|six|seven|ten|twelve)\s+(day|week|month)s\b/i, (m) => {
      const count = COUNT_WORDS[m[1].toLowerCase()] ?? Number(m[1]);
      if (!count) return null;
      const unit = m[2].toLowerCase();
      if (unit !== 'month') return daysScope(addDays(today, 1 - count * (unit === 'week' ? 7 : 1)), today);
      return daysScope(addDays(addMonthsClamped(today, -count), 1), today);
    })
    // Weeks start on Monday, like the week on Home.
    ?? found(/\b(?:last|previous) week\b/i, () => {
      const monday = addDays(today, -((today.getDay() + 6) % 7));
      return daysScope(addDays(monday, -7), addDays(monday, -1));
    })
    ?? found(/\b(?:last|previous) month\b/i, () => daysScope(new Date(now.getFullYear(), now.getMonth() - 1, 1), new Date(now.getFullYear(), now.getMonth(), 0)))
    ?? found(/\b(?:this year|year to date)\b/i, () => daysScope(new Date(now.getFullYear(), 0, 1), today))
    ?? found(/\b(?:last|previous) year\b/i, () => daysScope(new Date(now.getFullYear() - 1, 0, 1), new Date(now.getFullYear() - 1, 11, 31)))
    ?? found(/\b(last\s+)?(sunday|monday|tuesday|wednesday|thursday|friday|saturday)(?:['’]s)?\b/i, (m) => {
      const back = (today.getDay() - DAY_NAMES.indexOf(m[2].toLowerCase()) + 7) % 7;
      return dayScope(addDays(today, -(m[1] && !back ? 7 : back)));
    })
    ?? found(CALENDAR_DATE, (m) => {
      const request = calendarDateRequest(m[0], now);
      return request.status === 'valid' ? dayScope(new Date(`${request.date}T00:00:00`)) : null;
    })
    // "May" and "march" are ordinary words too, so those need a word such as "in" before them.
    ?? found(new RegExp(`\\b(?:(?:in|during|for|of|last|this)\\s+(${MONTH_PATTERN})|((?!may\\b|mar\\b|march\\b)(?:${MONTH_PATTERN})))\\b(?:,?\\s+(\\d{4})\\b)?`, 'i'), (m) => {
      const month = MONTH_ALIASES[(m[1] ?? m[2]).toLowerCase()];
      const year = m[3] ? Number(m[3]) : now.getFullYear() - (month > now.getMonth() ? 1 : 0);
      return daysScope(new Date(year, month, 1), new Date(year, month + 1, 0));
    })
    ?? found(/\b(?:in|during|for)\s+(20\d{2})\b/i, (m) => daysScope(new Date(Number(m[1]), 0, 1), new Date(Number(m[1]), 11, 31)))
    ?? { scope: null, rest: text };
}

/** Words that may appear in a question about totals without changing what is being asked. */
const KNOWN_WORDS = new Set((
  'a an the my me i ive have has had did do does is are was were be been can could you please just all any of in on for from at to by with and or also so far until through between during within '
  + 'it that this these those them same there about instead now then '
  + 'how much many what whats which show list find see view tell give get display '
  + 'total totals sum summary summarize summarise overall altogether break broken down breakdown split group grouped each per every day days daily category categories '
  + 'spend spent spending expense expenses expenditure income earn earned earnings receive received net amount taka tk bdt '
  + 'transaction transactions purchase purchases charge charges merchants actual make made most highest biggest largest top'
).split(' '));

/** True only when nothing in the message is left unexplained: no amount, name or unknown word. */
function onlyKnownWords(rest: string, category: string | null, ctx: AiContext) {
  const label = ctx.categories.find((item) => item.id === category)?.label ?? '';
  const naming = new Set(`${label} ${category ?? ''}`.toLocaleLowerCase().split(/[^\p{L}\p{N}]+/u));
  return rest.toLocaleLowerCase().replace(/['’]/g, '').split(/[^\p{L}\p{M}\p{N}]+/u)
    .every((word) => !word || naming.has(word) || KNOWN_WORDS.has(word));
}

/** The words of a Bangla or Banglish question about totals. Any other word leaves the message to the AI. */
const BANGLA_WORDS: [RegExp, string][] = ([
  ['এই মাসে|এ মাসে|চলতি মাসে|ei mashe|ei mase', 'this month'], ['গত মাসে|goto mashe|goto mase', 'last month'],
  ['এই সপ্তাহে|এ সপ্তাহে|ei shoptahe|ei soptahe', 'this week'], ['গত সপ্তাহে|goto shoptahe|goto soptahe', 'last week'],
  ['আজ|আজকে|আজকের|aj|ajke|ajker', 'today'], ['গতকাল|গতকালকে|গতকালের|gotokal|gotokalke|gotokaler', 'yesterday'],
  ['কত|কতো|koto', 'how much'], ['খরচ|ব্যয়|khoroch|khoros|khroch', 'spend'], ['আয়', 'income'], ['মোট|সর্বমোট', 'total'], ['টাকা', 'taka'], ['আমি|আমার|ami|amar', 'i'],
  ['করেছি|করলাম|করছি|করেছিলাম|হয়েছে|হয়েছিল|হলো|হল|korechi|korlam|korsi|korchi|holo|hoyeche|hoise|hoyese', 'did'],
] as [string, string][]).map(([words, english]) => [new RegExp(wholeWord(words.normalize('NFC')).source, 'giu'), english]);
const BANGLA_QUESTION = wholeWord('কত|কতো|koto');

function inEnglish(text: string) {
  const plain = text.normalize('NFC');
  return BANGLA_QUESTION.test(plain) ? BANGLA_WORDS.reduce((out, [words, english]) => out.replace(words, english), plain) : text;
}

/** "I spent on food" or "Paid for transport" describes something to add, not a question. */
const STATEMENT = /^\s*(?:i\s+|i['’]?ve\s+|have\s+)?(?:just\s+)?(?:spen[dt]|received|earned|made|got|had)\b/i;
const FOLLOW_UP = /^\s*(?:and|also|now|then|what about|how about)\b/i;

function boundedRange(startDate: string | null, endDate: string | null) {
  if (!startDate || !endDate) return true;
  const start = new Date(`${startDate}T00:00:00`);
  const end = new Date(`${endDate}T00:00:00`);
  const days = Math.floor((Date.UTC(end.getFullYear(), end.getMonth(), end.getDate())
    - Date.UTC(start.getFullYear(), start.getMonth(), start.getDate())) / 86_400_000) + 1;
  return Number.isFinite(days) && days > 0 && days <= MAX_RANGE_DAYS;
}

function isGeneralOrAmbiguousMessage(text: string) {
  if (configuredIdentityAnswer(text)) return true;
  if (/^(hi|hello|hey|good\s+(morning|afternoon|evening)|how\s+are\s+you)\b/i.test(text.trim())) return true;
  if (/\b(groq|openai|chatgpt|gpt[- ]?4o|gpt[- ]?oss|qwen)\b/i.test(text)
    && /\b(what|which|who|cost|costs|price|pricing|model|provider|company|subscription)\b/i.test(text)) return true;
  if (/i\s+(spent|spend)\s+(a\s+lot|too much)/i.test(text)
    && /\b(what|how|should|advice|do|recommend)\b/i.test(text)) return true;
  if (/\b(advice|recommend|what should i do|how should i)\b/i.test(text)
    && !/\b(tally|expense|spending|budget|transaction|category|income)\b/i.test(text)) return true;
  if (/\b(weather|joke|translate|stock|news|score|game)\b/i.test(text)
    && !/\b(expense|spending|income|transaction|budget|category|financial)\b/i.test(text)) return true;
  return false;
}

/**
 * Answers questions about totals and records on the phone. It acts only when it understands every
 * word: a message that adds, changes or asks for anything else returns null and goes to the AI.
 */
export function routeFinancialIntent(chat: ChatMessage[], ctx: AiContext): AiAction | null {
  const latestIndex = chat.findLastIndex((message) => message.from === 'user');
  if (latestIndex < 0) return null;
  const text = chat[latestIndex].from === 'user' ? inEnglish(chat[latestIndex].text.trim()) : '';
  if (!text || STATEMENT.test(text) || isGeneralOrAmbiguousMessage(text)) return null;
  if (dateClarification(text, ctx.now)) return null;

  const own = selectedCategory(text, ctx);
  const time = timeScope(text, ctx.now);
  if (!onlyKnownWords(time.rest, own, ctx)) return null;

  // Only the immediately preceding AI result may establish follow-up scope.
  const before = latestIndex > 0 ? chat[latestIndex - 1] : undefined;
  const previous = before?.from === 'ai' ? before.localAction : undefined;
  const pointsBack = /\b(that|those|these|them|it|same)\b/i.test(text);
  const followUp = previous && (pointsBack || FOLLOW_UP.test(text)) ? previous : undefined;
  if (/\bthat day\b/i.test(text) && previous
    && !(previous.date || (previous.startDate && previous.startDate === previous.endDate))) return null;

  // "Break that down" means nothing without an answer to point at.
  if (pointsBack && !previous && !time.scope && !own) return null;

  const category = own ?? (pointsBack ? followUp?.category : null) ?? null;
  let scope: TimeScope = time.scope
    ?? (followUp && { period: followUp.period, startDate: followUp.startDate, endDate: followUp.endDate, date: followUp.date })
    ?? { period: 'month', startDate: null, endDate: null, date: null };
  if (!boundedRange(scope.startDate, scope.endDate)) return null;

  const has = (pattern: RegExp) => pattern.test(text);
  const range = !!(explicitRange(text) || naturalRange(text, ctx.now));
  const byCategory = has(/\bcategor(?:y|ies)\b/i);
  const superlative = has(/\b(most|highest|biggest|largest|top)\b/i);
  const byDay = !byCategory && (has(/\b(each|per|every|by|which|what|that)\s+day\b|\beach\s+of\s+the\b.*\bdays\b|\bdaily\b|\bbreak(?:ing)?\s*down\b|\bbreakdown\b|\bsplit\b/i) || (superlative && has(/\bday\b/i)));

  if (byCategory) {
    return has(/\b(break|broken|breakdown|split|group|grouped|by|per|each|show|top|biggest|highest|largest|most)\b/i) ? blankAction('category_breakdown', scope) : null;
  }
  if (byDay) {
    if (!time.scope && !followUp) scope = { ...scope, period: 'week' };
    return blankAction('daily_breakdown', { ...scope, category });
  }
  if (superlative) {
    return has(/\b(expenses?|purchases?|transactions?|charges?|spending)\b/i) ? blankAction('top_expenses', { ...scope, category }) : null;
  }
  if (has(/\btransactions?\b|\b(show|list|find|which|see|view)\b.{0,40}\b(expenses?|purchases?|charges?|merchants)\b/i)) {
    if (has(/\bhow many\b/i)) return null;
    const pointsAtRecords = !!followUp && pointsBack;
    return time.scope || category || pointsAtRecords
      ? blankAction('find_transactions', { ...scope, query: pointsAtRecords ? 'expense' : '', category })
      : null;
  }
  // "And yesterday?" keeps the kind of answer; "What about food?" narrows it to a category.
  if (followUp && FOLLOW_UP.test(text) && (time.scope || own)) {
    return blankAction(category ? 'category_summary' : followUp.type, { ...scope, category });
  }
  if (category) {
    return scope.date ? blankAction('monthly_summary', { ...scope, category }) : blankAction('category_summary', { ...scope, category });
  }
  if (has(/\b(how much|total|totals|sum|summary|summari[sz]e|overall|spen[dt]|spending|expenses?|expenditure|income|earn|earned|earnings|receive|received|net)\b/i)) {
    return blankAction('monthly_summary', scope);
  }
  // A bare range such as "From December 1 to December 5" asks for the days in it.
  return range ? blankAction('daily_breakdown', scope) : null;
}

export function configuredIdentityAnswer(text: string) {
  if (!/\bwho\s+are\s+you\b|\b(what|which|who)\b.{0,50}\b(ai|model|provider|gpt|chatgpt|openai)\b|\b(gpt[- ]?4o|gpt[- ]?oss|qwen)\b/i.test(text)) {
    return null;
  }
  return `I'm Tally's assistant. This app uses ${AI_PROVIDER_LABEL} with text model ${TEXT_MODEL} and photo model ${PHOTO_MODEL}; I'm not GPT-4o.`;
}

/** Resolves app-local questions before any provider request, including safe date clarification. */
export function resolveLocalAiRequest(chat: ChatMessage[], ctx: AiContext): { text: string; action: AiAction } | null {
  const latest = [...chat].reverse().find((message) => message.from === 'user');
  if (!latest || latest.from !== 'user') return null;
  const identity = configuredIdentityAnswer(latest.text);
  if (identity) return { text: identity, action: blankAction('none', { period: 'month' }) };
  const clarification = dateClarification(latest.text, ctx.now);
  if (clarification) return { text: clarification, action: blankAction('none', { period: 'month' }) };
  const action = routeFinancialIntent(chat, ctx);
  return action ? { text: '', action } : null;
}

export function periodDates(action: AiAction, now: Date) {
  if (action.startDate && action.endDate) {
    return {
      start: new Date(`${action.startDate}T00:00:00`),
      end: addDays(new Date(`${action.endDate}T00:00:00`), 1),
    };
  }
  if (action.date) {
    const start = new Date(`${action.date}T00:00:00`);
    return { start, end: addDays(start, 1) };
  }
  if (action.period === 'all') return null;
  return periodRange(action.period, now);
}

export function isDateInActionScope(action: AiAction, date: string, now: Date) {
  const dates = periodDates(action, now);
  if (!dates) return true;
  const timestamp = new Date(date).getTime();
  return Number.isFinite(timestamp) && timestamp >= dates.start.getTime() && timestamp < dates.end.getTime();
}
