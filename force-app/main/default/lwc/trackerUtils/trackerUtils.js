/** Status__c values in pipeline order with their one color across the app. */
export const STATUS_COLORS = {
    Saved: '#94a3b8',
    Applying: '#7fb2ec',
    Applied: '#2a78d6',
    Interviewing: '#eb6834',
    Negotiating: '#7a4fd0',
    Accepted: '#1baf7a',
    Closed: '#64748b'
};
export const STATUSES = Object.keys(STATUS_COLORS);

const DAY_MS = 86400000;
const currency = new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0
});

export function statusDotStyle(status) {
    return `background-color: ${STATUS_COLORS[status] || STATUS_COLORS.Closed}`;
}

export function formatCurrency(amount) {
    return currency.format(amount || 0);
}

/** 33.33333 -> "33.3%", 40 -> "40%" */
export function formatPercent(value) {
    return `${Math.round((value || 0) * 10) / 10}%`;
}

/**
 * Parses Salesforce values. Date fields arrive as YYYY-MM-DD, which JavaScript reads
 * as UTC midnight, showing the previous day anywhere west of Greenwich.
 */
export function parseDate(value) {
    if (!value) return null;
    const parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    return parts
        ? new Date(Number(parts[1]), Number(parts[2]) - 1, Number(parts[3]))
        : new Date(value);
}

export function formatDate(value, options = { month: 'short', day: 'numeric' }) {
    const date = parseDate(value);
    return date ? date.toLocaleDateString('en-US', options) : '';
}

/** Whole calendar days from today: 0 today, 1 tomorrow, -1 yesterday. */
export function daysFromToday(value, now = new Date()) {
    const date = parseDate(value);
    const midnight = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
    return Math.round((midnight(date) - midnight(now)) / DAY_MS);
}

export function relativeDay(value, now = new Date()) {
    if (!value) return '';
    const days = daysFromToday(value, now);
    if (days === 0) return 'Today';
    if (days === 1) return 'Tomorrow';
    if (days === -1) return 'Yesterday';
    return days > 0 ? `In ${days} days` : `${-days} days ago`;
}

/** Status counts shaped for the shared .bar-row markup; longest bar fills the track. */
export function toStatusBars(breakdown = []) {
    const total = breakdown.reduce((sum, item) => sum + item.count, 0);
    const largest = Math.max(1, ...breakdown.map((item) => item.count));
    return breakdown.map((item) => ({
        label: item.label,
        count: item.count,
        share: formatPercent(total ? Math.round((item.count / total) * 100) : 0),
        dotStyle: statusDotStyle(item.label),
        barStyle: `width: ${(item.count / largest) * 100}%; ${statusDotStyle(item.label)}`
    }));
}

/** Finds the useful message in any Apex, UI API or JavaScript error. */
export function reduceError(error) {
    const body = error?.body;
    const output = body?.output;
    const messages = [
        ...Object.values(output?.fieldErrors || {}).flat(),
        ...(output?.errors || [])
    ].map((item) => item.message);
    return (
        messages.join(' ') ||
        body?.message ||
        error?.message ||
        'Something went wrong. Please try again.'
    );
}

/** Quotes a value for CSV and stops spreadsheets running it as a formula. */
export function csvCell(value) {
    const text = value === null || value === undefined ? '' : String(value);
    const safe = typeof value === 'string' && /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
    return `"${safe.replace(/"/g, '""')}"`;
}

export function downloadCsv(rows, filePrefix) {
    const csv = rows.map((row) => row.map(csvCell).join(',')).join('\r\n');
    // The byte order mark makes Excel read accented names correctly
    const url = URL.createObjectURL(new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `${filePrefix}-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
}
