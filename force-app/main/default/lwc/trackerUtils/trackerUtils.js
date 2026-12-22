/**
 * Shared helpers for the Job Application Tracker components.
 */

/** Status picklist values in the order an application moves through them. */
export const STATUS_ORDER = ['Saved', 'Applying', 'Applied', 'Interviewing', 'Negotiating', 'Accepted', 'Closed'];

/** 2026 single-filer rates, used only until Tax_Configuration__mdt has loaded. */
export const DEFAULT_TAX_CONFIG = {
    taxYear: 2026,
    standardDeduction: 16100,
    socialSecurityRate: 0.062,
    socialSecurityWageBase: 184500,
    medicareRate: 0.0145,
    taxBrackets: [
        { min: 0, max: 12400, rate: 0.1 },
        { min: 12400, max: 50400, rate: 0.12 },
        { min: 50400, max: 105700, rate: 0.22 },
        { min: 105700, max: 201775, rate: 0.24 },
        { min: 201775, max: 256225, rate: 0.32 },
        { min: 256225, max: 640600, rate: 0.35 },
        { min: 640600, max: 999999999, rate: 0.37 }
    ]
};

const MS_PER_DAY = 24 * 60 * 60 * 1000;

const currencyFormat = new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0
});

export function formatCurrency(amount) {
    return currencyFormat.format(amount || 0);
}

/** One decimal at most: 37.5%, 40%. */
export function formatPercent(value) {
    return `${Math.round((value || 0) * 10) / 10}%`;
}

export function statusClass(status) {
    return `badge badge-${(status || 'saved').toLowerCase()}`;
}

/**
 * Reads a Salesforce Date ("2026-12-13") as that calendar day.
 * new Date("2026-12-13") means midnight UTC, which is the day before anywhere in the Americas.
 */
export function parseDay(value) {
    if (!value) {
        return null;
    }
    const [year, month, day] = value.slice(0, 10).split('-').map(Number);
    return new Date(year, month - 1, day);
}

export function formatDay(value, options = { month: 'short', day: 'numeric' }) {
    const day = parseDay(value);
    return day ? day.toLocaleDateString('en-US', options) : '';
}

/** Formats a Date as a Salesforce Date value in local time. */
export function toDayValue(date) {
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${date.getFullYear()}-${month}-${day}`;
}

/** Whole calendar days from today; negative means in the past. */
export function daysFromToday(date) {
    const startOf = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
    // Rounding absorbs the 23- and 25-hour days around clock changes
    return Math.round((startOf(date) - startOf(new Date())) / MS_PER_DAY);
}

/** "Today", "Tomorrow", "In 3 days", "Yesterday", "2 weeks ago". */
export function relativeDay(date) {
    const days = daysFromToday(date);
    if (days === 0) return 'Today';
    if (days === 1) return 'Tomorrow';
    if (days === -1) return 'Yesterday';
    if (days > 0) return `In ${days} days`;

    const past = -days;
    const plural = (count, unit) => `${count} ${unit}${count === 1 ? '' : 's'} ago`;
    if (past < 7) return plural(past, 'day');
    if (past < 30) return plural(Math.floor(past / 7), 'week');
    return plural(Math.floor(past / 30), 'month');
}

/** Mirrors the Status_Progression_Validation rule, so the UI only offers moves that will save. */
export function allowedNextStatuses(status) {
    if (status === 'Closed') return ['Applied'];
    if (status === 'Accepted') return ['Closed'];
    return STATUS_ORDER.filter((next) => next !== status && (next !== 'Negotiating' || status === 'Interviewing'));
}

/** Pulls the most useful message out of an Apex, UI API or JavaScript error. */
export function errorMessage(error, fallback = 'Something went wrong. Please try again.') {
    const body = error?.body;
    const output = body?.output;
    const fieldErrors = Object.values(output?.fieldErrors || body?.fieldErrors || {}).flat();
    const first = fieldErrors[0] || output?.errors?.[0] || body?.pageErrors?.[0] || (Array.isArray(body) && body[0]);
    return first?.message || body?.message || error?.message || fallback;
}

const roundCents = (amount) => Math.round(amount * 100) / 100;

/** Estimates yearly take-home pay for a single filer. */
export function calculateTakeHome(salary, config = DEFAULT_TAX_CONFIG) {
    const gross = Math.max(0, Number(salary) || 0);
    const taxable = Math.max(0, gross - config.standardDeduction);

    const federalTax = roundCents(
        config.taxBrackets.reduce(
            (total, { min, max, rate }) => total + Math.max(0, Math.min(taxable, max) - min) * rate,
            0
        )
    );
    const socialSecurityTax = roundCents(Math.min(gross, config.socialSecurityWageBase) * config.socialSecurityRate);
    const medicareTax = roundCents(gross * config.medicareRate);
    const totalTax = roundCents(federalTax + socialSecurityTax + medicareTax);

    return {
        gross,
        federalTax,
        socialSecurityTax,
        medicareTax,
        totalTax,
        takeHomeYearly: roundCents(gross - totalTax),
        effectiveRate: gross > 0 ? (totalTax / gross) * 100 : 0
    };
}
