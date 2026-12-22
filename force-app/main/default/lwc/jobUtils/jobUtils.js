/** Shared status rules and formatting for the job tracker components. */
import TIME_ZONE from '@salesforce/i18n/timeZone';

/** Every value of Job_Application__c.Status__c, in pipeline order. */
export const STATUSES = ['Saved', 'Applying', 'Applied', 'Interviewing', 'Negotiating', 'Accepted', 'Closed'];

const INTERVIEW_STATUSES = new Set(['Interviewing', 'Negotiating', 'Accepted']);
const DAY_MS = 24 * 60 * 60 * 1000;
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

export const reachedInterview = (status) => INTERVIEW_STATUSES.has(status);

/** Mirrors the Status_Progression_Validation rule, so the UI only offers moves that will save. */
export function canMoveStatus(from, to) {
    if (from === to) return false;
    if (from === 'Closed') return to === 'Applied';
    if (from === 'Accepted') return to === 'Closed';
    if (to === 'Negotiating') return from === 'Interviewing';
    return true;
}

export const badgeClass = (status) => `badge badge-${(status || '').toLowerCase()}`;

const currencyFormat = new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0
});

export const formatCurrency = (amount) => currencyFormat.format(amount || 0);

/** One decimal at most: 33.3%, 50% */
export const formatPercent = (value) => `${Math.round((value || 0) * 10) / 10}%`;

const wallClock = new Intl.DateTimeFormat('en-US', {
    timeZone: TIME_ZONE,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric'
});

/**
 * Salesforce shows and validates times in the time zone from the user's profile, which can differ from
 * the browser's. Returns a Date whose local parts (getHours, getDay...) are the user's wall-clock time.
 */
export function toUserTime(value) {
    const parts = {};
    wallClock.formatToParts(new Date(value)).forEach(({ type, value: text }) => {
        parts[type] = Number(text);
    });
    return new Date(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute);
}

/** A date in the format Date fields use, counted from the user's today: "2026-03-01" */
export function dateFromToday(days, now = new Date()) {
    const today = toUserTime(now);
    const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() + days);
    const twoDigits = (number) => String(number).padStart(2, '0');
    return `${date.getFullYear()}-${twoDigits(date.getMonth() + 1)}-${twoDigits(date.getDate())}`;
}

/** The reverse of toUserTime: the ISO instant at which the user's clock shows these local parts. */
export function fromUserTime(date) {
    const asUtc = (local) =>
        Date.UTC(local.getFullYear(), local.getMonth(), local.getDate(), local.getHours(), local.getMinutes());
    const target = asUtc(date);
    let instant = target;
    // The second pass settles times close to a daylight-saving change
    for (let pass = 0; pass < 2; pass++) {
        instant += target - asUtc(toUserTime(instant));
    }
    return new Date(instant).toISOString();
}

/**
 * Date fields arrive as "2026-03-01". new Date() reads that as UTC midnight, which displays as the
 * previous day in the Americas, so build date-only values in local time.
 */
export function parseDate(value) {
    if (!value) return null;
    if (typeof value === 'string' && DATE_ONLY.test(value)) {
        const [year, month, day] = value.split('-').map(Number);
        return new Date(year, month - 1, day);
    }
    return toUserTime(value);
}

export function formatTime(value) {
    return toUserTime(value).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}

export function formatDate(value, options = { month: 'short', day: 'numeric', year: 'numeric' }) {
    const date = parseDate(value);
    return date ? date.toLocaleDateString('en-US', options) : '';
}

/** Whole calendar days from today: 0 today, 1 tomorrow, -1 yesterday. */
export function daysFromToday(value, now = new Date()) {
    const date = parseDate(value);
    if (!date) return null;
    const day = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    const userNow = toUserTime(now);
    const today = new Date(userNow.getFullYear(), userNow.getMonth(), userNow.getDate());
    return Math.round((day - today) / DAY_MS);
}

const plural = (count, unit) => `${count} ${unit}${count === 1 ? '' : 's'}`;

/** "Today", "Tomorrow", "In 3 days", "Yesterday", "2 weeks ago" */
export function relativeDay(value, now = new Date()) {
    const days = daysFromToday(value, now);
    if (days === null) return '';
    if (days === 0) return 'Today';
    if (days === 1) return 'Tomorrow';
    if (days === -1) return 'Yesterday';
    if (days > 0) return `In ${days} days`;
    const past = -days;
    if (past < 7) return `${past} days ago`;
    if (past < 30) return `${plural(Math.floor(past / 7), 'week')} ago`;
    return `${plural(Math.floor(past / 30), 'month')} ago`;
}

/** Turns an Apex, UI API or JavaScript error into one readable sentence. */
export function errorMessage(error, fallback = 'Something went wrong. Please try again.') {
    const body = error?.body;
    const messages = [
        ...Object.values(body?.output?.fieldErrors || body?.fieldErrors || {}).flat(),
        ...(body?.output?.errors || body?.pageErrors || [])
    ]
        .map((item) => item.message)
        .filter(Boolean);
    return messages.join(' ') || body?.message || error?.message || fallback;
}

/** Escapes a CSV cell and stops spreadsheets from running it as a formula. */
export function csvCell(value) {
    const text = value === null || value === undefined ? '' : String(value);
    const safe = typeof value === 'string' && /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
    return `"${safe.replace(/"/g, '""')}"`;
}
