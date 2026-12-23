/** Federal pay estimate for a single filer. Mirrors SalaryCalculationService.cls. */

// Used only until the active Tax_Configuration__mdt record loads (or if it can't).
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

const cents = (amount) => Math.round(amount * 100) / 100;

export function calculatePay(salary, config) {
    const gross = Math.max(0, salary || 0);
    const taxableIncome = Math.max(0, gross - config.standardDeduction);
    const federalTax = cents(
        config.taxBrackets.reduce(
            (tax, { min, max, rate }) => tax + Math.max(0, Math.min(taxableIncome, max) - min) * rate,
            0
        )
    );
    const socialSecurityTax = cents(Math.min(gross, config.socialSecurityWageBase) * config.socialSecurityRate);
    const medicareTax = cents(gross * config.medicareRate);
    const totalTax = cents(federalTax + socialSecurityTax + medicareTax);
    const takeHomeYearly = cents(gross - totalTax);
    return {
        federalTax,
        socialSecurityTax,
        medicareTax,
        totalTax,
        takeHomeYearly,
        takeHomeMonthly: cents(takeHomeYearly / 12)
    };
}
