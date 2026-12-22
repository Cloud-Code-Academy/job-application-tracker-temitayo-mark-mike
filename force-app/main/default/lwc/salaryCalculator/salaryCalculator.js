import { LightningElement, api, wire } from 'lwc';
import { getRecord, updateRecord } from 'lightning/uiRecordApi';
import { ShowToastEvent } from 'lightning/platformShowToastEvent';
import getActiveTaxConfiguration from '@salesforce/apex/TaxConfigurationService.getActiveTaxConfiguration';
import { formatCurrency, formatPercent, reduceError } from 'c/trackerUtils';

import ID_FIELD from '@salesforce/schema/Job_Application__c.Id';
import SALARY_FIELD from '@salesforce/schema/Job_Application__c.Salary__c';

const MAX_SALARY = 10000000;

// Used only until Tax_Configuration__mdt loads, or if it cannot be read
const DEFAULT_TAX_CONFIG = {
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
        { min: 640600, max: Infinity, rate: 0.37 }
    ]
};

const roundCents = (value) => Math.round(value * 100) / 100;

export default class SalaryCalculator extends LightningElement {
    @api recordId;

    taxConfig = DEFAULT_TAX_CONFIG;
    salary;
    compareSalary;
    calculationError;
    isSaving = false;

    @wire(getActiveTaxConfiguration)
    wiredTaxConfig({ data }) {
        if (data?.taxBrackets) {
            this.taxConfig = data;
        }
    }

    @wire(getRecord, { recordId: '$recordId', fields: [SALARY_FIELD] })
    wiredRecord({ error, data }) {
        if (data) {
            this.salary = data.fields[SALARY_FIELD.fieldApiName].value ?? undefined;
        } else if (error) {
            this.showToast('Salary could not be loaded', reduceError(error), 'error');
        }
    }

    get hasResults() {
        return this.salary > 0 && !this.calculationError;
    }

    get isComparing() {
        return this.hasResults && this.compareSalary > 0;
    }

    get isSaveDisabled() {
        return !this.hasResults || this.isSaving;
    }

    get resultsClass() {
        return this.isComparing ? 'grid-2' : 'section';
    }

    get offers() {
        const offers = [this.toOffer('a', this.isComparing ? 'First offer' : 'Your take-home pay', this.salary)];
        if (this.isComparing) {
            offers.push(this.toOffer('b', 'Second offer', this.compareSalary));
        }
        return offers;
    }

    get comparisonText() {
        if (!this.isComparing) return '';
        const gross = this.compareSalary - this.salary;
        if (gross === 0) return 'Both offers pay the same.';
        const net = this.calculate(this.compareSalary).takeHome - this.calculate(this.salary).takeHome;
        return (
            `The ${gross > 0 ? 'second' : 'first'} offer pays ${formatCurrency(Math.abs(gross))} more, ` +
            `which is ${formatCurrency(Math.abs(net))} more a year after tax ` +
            `(${formatCurrency(Math.abs(net) / 12)} a month).`
        );
    }

    get assumptions() {
        const { taxYear, standardDeduction } = this.taxConfig;
        return (
            `Estimate for a single filer using ${taxYear} federal rates and the ` +
            `${formatCurrency(standardDeduction)} standard deduction. State and local tax, benefits, ` +
            'retirement contributions and the Additional Medicare Tax are not included.'
        );
    }

    handleSalaryChange(event) {
        const { name } = event.target;
        const value = parseFloat(event.detail.value);
        this[name] = Number.isNaN(value) ? undefined : value;
        const entered = [this.salary, this.compareSalary].filter((amount) => amount !== undefined);
        if (entered.some((amount) => amount < 0)) {
            this.calculationError = 'Salary cannot be negative.';
        } else if (entered.some((amount) => amount > MAX_SALARY)) {
            this.calculationError = `Enter a salary of ${formatCurrency(MAX_SALARY)} or less.`;
        } else {
            this.calculationError = undefined;
        }
    }

    handleReset() {
        this.salary = undefined;
        this.compareSalary = undefined;
        this.calculationError = undefined;
        this.template.querySelectorAll('lightning-input').forEach((input) => {
            input.value = null;
        });
    }

    async handleSaveToRecord() {
        this.isSaving = true;
        try {
            // The trigger works out the tax fields from the same configuration
            await updateRecord({
                fields: {
                    [ID_FIELD.fieldApiName]: this.recordId,
                    [SALARY_FIELD.fieldApiName]: this.salary
                }
            });
            this.showToast('Saved', 'Salary and take-home pay updated on the application.', 'success');
        } catch (error) {
            this.showToast('Salary not saved', reduceError(error), 'error');
        } finally {
            this.isSaving = false;
        }
    }

    /** Mirrors SalaryCalculationService so the page and saved records agree. */
    calculate(gross) {
        const config = this.taxConfig;
        const taxable = Math.max(0, gross - config.standardDeduction);
        const federal = roundCents(
            config.taxBrackets.reduce(
                (total, { min, max, rate }) => total + Math.max(0, Math.min(taxable, max) - min) * rate,
                0
            )
        );
        const socialSecurity = roundCents(
            Math.min(gross, config.socialSecurityWageBase) * config.socialSecurityRate
        );
        const medicare = roundCents(gross * config.medicareRate);
        return {
            federal,
            socialSecurity,
            medicare,
            takeHome: roundCents(gross - federal - socialSecurity - medicare)
        };
    }

    toOffer(key, title, gross) {
        const result = this.calculate(gross);
        const parts = [
            ['Take-home', result.takeHome, '#1baf7a'],
            ['Federal income tax', result.federal, '#2a78d6'],
            ['Social Security', result.socialSecurity, '#eb6834'],
            ['Medicare', result.medicare, '#7a4fd0']
        ].map(([label, value, color]) => {
            const share = (value / gross) * 100;
            const amount = formatCurrency(value);
            return {
                label,
                amount,
                share: formatPercent(share),
                title: `${label}: ${amount} (${formatPercent(share)})`,
                dotStyle: `background-color: ${color}`,
                barStyle: `width: ${share}%; background-color: ${color}`
            };
        });
        return {
            key,
            title,
            gross: formatCurrency(gross),
            takeHome: formatCurrency(result.takeHome),
            parts,
            description: parts.map((part) => part.title).join(', '),
            periods: [
                { label: 'Per month', value: formatCurrency(result.takeHome / 12) },
                { label: 'Every 2 weeks', value: formatCurrency(result.takeHome / 26) },
                { label: 'Per week', value: formatCurrency(result.takeHome / 52) }
            ]
        };
    }

    showToast(title, message, variant) {
        this.dispatchEvent(new ShowToastEvent({ title, message, variant }));
    }
}
