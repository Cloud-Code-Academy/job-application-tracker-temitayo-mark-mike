const MS_PER_DAY = 24 * 60 * 60 * 1000;

// Every Job_Application__c.Status__c value, in pipeline order
export const STATUSES = ['Saved', 'Applying', 'Applied', 'Interviewing', 'Negotiating', 'Accepted', 'Closed'];

const STATUS_CONFIG = {
    Saved: { color: '#64748b', icon: 'utility:bookmark' },
    Applying: { color: '#0891b2', icon: 'utility:edit' },
    Applied: { color: '#2563eb', icon: 'utility:send' },
    Interviewing: { color: '#d97706', icon: 'utility:people' },
    Negotiating: { color: '#7c3aed', icon: 'utility:moneybag' },
    Accepted: { color: '#059669', icon: 'utility:success' },
    Closed: { color: '#6b7280', icon: 'utility:close' }
};

export function statusColor(status) {
    return (STATUS_CONFIG[status] || STATUS_CONFIG.Closed).color;
}

export function statusIcon(status) {
    return (STATUS_CONFIG[status] || STATUS_CONFIG.Closed).icon;
}

export function statusBadgeClass(status) {
    return `status-badge status-${(status || 'saved').toLowerCase()}`;
}

/**
 * Statuses a record may move to. Mirrors the Status_Progression_Validation rule, which remains the authority.
 */
export function allowedTransitions(from) {
    if (from === 'Closed') return ['Applied'];
    if (from === 'Accepted') return ['Closed'];
    return STATUSES.filter((to) => to !== from && (to !== 'Negotiating' || from === 'Interviewing'));
}

/**
 * Parses Salesforce values. Date-only strings are read as local dates: new Date('2025-01-15')
 * is midnight UTC, which displays as January 14 anywhere west of Greenwich.
 */
export function parseDate(value) {
    if (!value) return null;
    if (value instanceof Date) return value;
    const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    const date = dateOnly
        ? new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]))
        : new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
}

export function formatDate(value, options = { month: 'short', day: 'numeric' }) {
    const date = parseDate(value);
    return date ? date.toLocaleDateString('en-US', options) : '';
}

/** Whole calendar days from today; negative values are in the past. */
export function daysFromToday(value) {
    const date = parseDate(value);
    if (!date) return null;
    const midnight = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
    return Math.round((midnight(date) - midnight(new Date())) / MS_PER_DAY);
}

const plural = (count, unit) => `${count} ${unit}${count === 1 ? '' : 's'}`;

export function relativeDay(value) {
    const days = daysFromToday(value);
    if (days === null) return '';
    if (days === 0) return 'Today';
    if (days === 1) return 'Tomorrow';
    if (days === -1) return 'Yesterday';
    if (days > 0) return `In ${plural(days, 'day')}`;
    const ago = -days;
    if (ago < 7) return `${plural(ago, 'day')} ago`;
    if (ago < 30) return `${plural(Math.floor(ago / 7), 'week')} ago`;
    return `${plural(Math.floor(ago / 30), 'month')} ago`;
}

export function formatCurrency(amount) {
    return new Intl.NumberFormat('en-US', {
        style: 'currency',
        currency: 'USD',
        maximumFractionDigits: 0
    }).format(amount || 0);
}

export function roundRate(value) {
    return Math.round((value || 0) * 10) / 10;
}

/** Best available message from an Apex, UI API or JavaScript error. */
export function reduceError(error, fallback = 'An unexpected error occurred') {
    const output = error?.body?.output;
    const fieldErrors = Object.values(output?.fieldErrors || {}).flat();
    const messages = [...(output?.errors || []), ...fieldErrors].map((e) => e.message).filter(Boolean);
    return messages.join(' ') || error?.body?.message || error?.message || fallback;
}

/** Quotes a CSV value and neutralises leading characters spreadsheets would run as a formula. */
export function csvCell(value) {
    const text = value === null || value === undefined ? '' : String(value);
    const safe = typeof value !== 'number' && /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
    return `"${safe.replace(/"/g, '""')}"`;
}
