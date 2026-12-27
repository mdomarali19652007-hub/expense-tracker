import { AI_PROVIDER_LABEL, PHOTO_MODEL, TEXT_MODEL, type AiAction, type AiContext, type AiActionType, type ChatMessage } from './ai-entry';
import { addDays, periodRange, startOfDay } from './stats';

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

function exactDay(text: string, now: Date): string | null {
  const request = requestedDate(text, now);
  return request.status === 'valid' ? request.date : null;
}

function dateClarification(text: string, now: Date) {
  const hasFinancialIntent = /\b(spen[dt]|expense|transaction|income|paid|purchase|cost|how much|total)\b/i.test(text);
  if (!hasFinancialIntent) return null;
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

function naturalRange(text: string, now: Date) {
  if (!/\b(from|between|through|to|until)\b/i.test(text)) return null;
  const monthNames = 'January|February|March|April|May|June|July|August|September|October|November|December';
  const rangePattern = new RegExp(
    `(?:from\\s+)?(${monthNames})\\s+(\\d{1,2})(?:,\\s*(\\d{4}))?\\s*(?:to|through|until|-)\\s*(${monthNames})\\s+(\\d{1,2})(?:,\\s*(\\d{4}))?`,
    'i',
  );
  const match = text.match(rangePattern);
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

function periodFrom(text: string): AiAction['period'] | null {
  if (/\b(this week|past 7 days|last 7 days|this past week)\b/i.test(text)) return 'week';
  if (/\b(this month|month to date|so far this month)\b/i.test(text)) return 'month';
  if (/\b(all time|ever|entire history)\b/i.test(text)) return 'all';
  return null;
}

function scopeFrom(text: string, previous: AiAction | undefined, now: Date) {
  const range = explicitRange(text);
  const natural = naturalRange(text, now);
  if (range) return { period: 'week' as const, ...range, date: null };
  if (natural) return { period: 'week' as const, ...natural, date: null };

  const date = exactDay(text, now);
  if (date) return { period: 'week' as const, startDate: date, endDate: date, date };

  const period = periodFrom(text);
  if (period) return { period, startDate: null, endDate: null, date: null };

  if (/\blast month\b/i.test(text)) {
    const start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const end = new Date(now.getFullYear(), now.getMonth(), 0);
    return { period: 'month' as const, startDate: dayString(start), endDate: dayString(end), date: null };
  }

  if (previous) {
    return {
      period: previous.period,
      startDate: previous.startDate,
      endDate: previous.endDate,
      date: previous.date,
    };
  }

  return { period: 'month' as const, startDate: null, endDate: null, date: null };
}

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

/** Deterministically handles clear local financial questions and references to prior local reads. */
export function routeFinancialIntent(chat: ChatMessage[], ctx: AiContext): AiAction | null {
  const latestIndex = chat.findLastIndex((message) => message.from === 'user');
  if (latestIndex < 0) return null;
  const text = chat[latestIndex].from === 'user' ? chat[latestIndex].text.trim() : '';
  if (!text) return null;
  if (isGeneralOrAmbiguousMessage(text)) return null;
  if (dateClarification(text, ctx.now)) return null;

  // Only the immediately preceding AI result may establish follow-up scope.
  const previous = latestIndex > 0 && chat[latestIndex - 1]?.from === 'ai'
    ? chat[latestIndex - 1]
    : undefined;
  const previousAction = previous?.from === 'ai' ? previous.localAction : undefined;
  const referencesPriorResult = /\b(that|those|these|them|it|same)\b/i.test(text);
  const category = selectedCategory(text, ctx) ?? (referencesPriorResult ? previousAction?.category : null) ?? null;
  if (/\bthat day\b/i.test(text) && previousAction
    && !(previousAction.date || (previousAction.startDate && previousAction.startDate === previousAction.endDate))) {
    return null;
  }
  let scope = scopeFrom(text, previousAction, ctx.now);
  if (!boundedRange(scope.startDate, scope.endDate)) return null;

  const customRange = explicitRange(text) || naturalRange(text, ctx.now);
  if (customRange) {
    const explicitlyDaily = /\b(each\s+day|each\s+of\s+the\s+(?:last|past)\s+7\s+days|per\s+day|daily|day[\s-]by[\s-]day|break\s*down|breakdown)\b/i.test(text);
    const asksTransactions = !explicitlyDaily
      && (/\b(actual\s+)?transactions?\b/i.test(text)
      || /\b(show|list|find|which)\b.{0,40}\b(expenses?|purchases?|charges?|merchants?)\b/i.test(text));
    const asksSummary = /\b(how much|total|summary|summari[sz]e|spen[dt])\b/i.test(text)
      && !/\beach\s+day\b|\bdaily\b|\bday[\s-]by[\s-]day\b|\bbreak\s*down\b/i.test(text);
    if (asksTransactions) {
      return blankAction('find_transactions', {
        ...scope,
        query: '',
        category,
      });
    }
    if (asksSummary) {
      return blankAction('monthly_summary', { ...scope, category });
    }
    if (/\b(break|split|group)\b.{0,30}\bby\b.{0,20}\bcategor(?:y|ies)\b/i.test(text)) {
      return blankAction('category_breakdown', scope);
    }
    if (!/\b(show|list|find|actual|transactions?)\b/i.test(text)) {
      return blankAction('daily_breakdown', { ...scope, category });
    }
  }

  const explicitlyDaily = /\b(each\s+day|each\s+of\s+the\s+(?:last|past)\s+7\s+days|per\s+day|daily|day[\s-]by[\s-]day|break\s*down|breakdown)\b/i.test(text);
  const explicitTransactions =
    !explicitlyDaily
    && (/\b(actual\s+)?transactions?\b/i.test(text)
    || /\b(show|list|find|which)\b.{0,40}\b(expenses?|purchases?|charges?|merchants?)\b/i.test(text)
    || /\b(expenses?|purchases?|charges?|merchants?)\b.{0,40}\b(on|from)\b/i.test(text)
      && /\b(show|list|find|which)\b/i.test(text));
  const followupTransactions = previousAction
    && /\b(those|these|them|that)\s+(expenses?|transactions?)\b/i.test(text);
  if (explicitTransactions || followupTransactions) {
    const dateQuery = !!(scope.date || scope.startDate);
    const query = followupTransactions ? 'expense' : '';
    if (query || dateQuery || category) {
      return blankAction('find_transactions', {
        ...scope,
        query,
        category,
      });
    }
    return null;
  }

  const categoryFollowup = previousAction && /\b(break|split|group|show)\b.{0,35}\b(by\s+)?categor(?:y|ies)\b/i.test(text);
  if (categoryFollowup) {
    return blankAction('category_breakdown', scope);
  }
  if (/\b(that|this|it|those|these)\b/i.test(text)
    && /\b(break|split|group)\b.{0,35}\b(by\s+)?categor(?:y|ies)\b/i.test(text)
    && !previousAction) {
    return null;
  }

  const dailyFollowup = previousAction && /\b(break|split|show|give)\b.{0,35}\b(by\s+)?(day|daily|each\s+day)\b/i.test(text);
  const dailyIntent = /\b(each\s+day|each\s+of\s+the\s+(?:last|past)\s+7\s+days|per\s+day|daily|day[\s-]by[\s-]day|which\s+day|what\s+day)\b/i.test(text)
    || (/\b(most|highest|biggest)\b/i.test(text) && /\bday\b/i.test(text));
  if ((dailyIntent || dailyFollowup) && !scope.startDate && !periodFrom(text) && !previousAction) {
    scope = { ...scope, period: 'week' };
  }
  const oneDay = !!scope.date;
  const exactDaySummary = oneDay
    && /\b(how much|what did|total|summary|spen[dt]|cost)\b/i.test(text)
    && !/\b(break down|breakdown|each day|per day|daily)\b/i.test(text);
  if (exactDaySummary) {
    return blankAction('monthly_summary', { ...scope, category });
  }
  if (dailyFollowup || dailyIntent || (oneDay && !explicitTransactions)) {
    return blankAction('daily_breakdown', { ...scope, category });
  }

  if (category && /\b(spen[dt]|expense|cost|how much|total|breakdown|break down)\b/i.test(text)) {
    return blankAction('category_summary', { ...scope, category });
  }

  const categoryBreakdownIntent = /\b(break|split|group)\b.{0,30}\b(by\s+)?categor(?:y|ies)\b/i.test(text)
    || /\b(spending|expenses?)\s+by\s+categor(?:y|ies)\b/i.test(text);
  if (categoryBreakdownIntent) {
    return blankAction('category_breakdown', scope);
  }

  const aggregateIntent = /\b(how much|total|summary|summari[sz]e|spen[dt]|expenses?|income|received|net)\b/i.test(text);
  const aggregateFollowup = previousAction && /\b(what about|and|also|instead)\b/i.test(text)
    && /\b(week|month|today|yesterday|total|spent|spending|expenses?)\b/i.test(text);
  if (aggregateIntent || aggregateFollowup) {
    return blankAction('monthly_summary', { ...scope, category });
  }

  return null;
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
