import { LightningElement, api, wire } from 'lwc';
import { getRecord, getFieldValue, updateRecord } from 'lightning/uiRecordApi';
import { ShowToastEvent } from 'lightning/platformShowToastEvent';
import getActiveTaxConfiguration from '@salesforce/apex/TaxConfigurationService.getActiveTaxConfiguration';
import SALARY_FIELD from '@salesforce/schema/Job_Application__c.Salary__c';
import FEDERAL_TAX_FIELD from '@salesforce/schema/Job_Application__c.Federal_Tax__c';
import SOCIAL_SECURITY_TAX_FIELD from '@salesforce/schema/Job_Application__c.Social_Security_Tax__c';
import MEDICARE_TAX_FIELD from '@salesforce/schema/Job_Application__c.Medicare_Tax__c';
import TAKE_HOME_YEARLY_FIELD from '@salesforce/schema/Job_Application__c.Take_Home_Pay_Yearly__c';
import TAKE_HOME_MONTHLY_FIELD from '@salesforce/schema/Job_Application__c.Take_Home_Pay_Monthly__c';
import { errorMessage, formatCurrency, formatPercent } from 'c/jobUtils';
import { DEFAULT_TAX_CONFIG, calculatePay } from './taxMath';

const MAX_SALARY = 10000000;

export default class SalaryCalculator extends LightningElement {
    @api recordId;

    taxConfig = DEFAULT_TAX_CONFIG;
    salary = 0;
    otherSalary = 0;
    isComparing = false;
    isSaving = false;
    loadError;

    @wire(getActiveTaxConfiguration)
    wiredTaxConfig({ data }) {
        // On error the built-in rates stay in place, so the calculator keeps working
        if (data?.taxBrackets) {
            this.taxConfig = { ...DEFAULT_TAX_CONFIG, ...data };
        }
    }

    @wire(getRecord, { recordId: '$recordId', fields: [SALARY_FIELD] })
    wiredRecord({ data, error }) {
        if (data) {
            this.salary = getFieldValue(data, SALARY_FIELD) || 0;
            this.loadError = undefined;
        } else if (error) {
            this.loadError = errorMessage(error, "This application's salary could not be loaded.");
        }
    }

    get error() {
        if (this.loadError) return this.loadError;
        const salaries = this.isComparing ? [this.salary, this.otherSalary] : [this.salary];
        if (salaries.some((value) => value < 0)) return 'Enter a salary of zero or more.';
        if (salaries.some((value) => value > MAX_SALARY)) {
            return `Enter a salary up to ${formatCurrency(MAX_SALARY)}.`;
        }
        return undefined;
    }

    get pay() {
        return calculatePay(this.salary, this.taxConfig);
    }

    get hasResult() {
        return this.salary > 0 && !this.error;
    }

    get showPrompt() {
        return !this.hasResult && !this.error;
    }

    get showComparison() {
        return this.hasResult && this.isComparing && this.otherSalary > 0;
    }

    get salaryLabel() {
        return this.isComparing ? 'Offer A: annual salary' : 'Annual salary';
    }

    get salaryValue() {
        return this.salary || '';
    }

    get otherSalaryValue() {
        return this.otherSalary || '';
    }

    get compareLabel() {
        return this.isComparing ? 'Stop comparing' : 'Compare another offer';
    }

    get cannotSave() {
        return this.isSaving || !this.hasResult;
    }

    get takeHome() {
        const yearly = this.pay.takeHomeYearly;
        return {
            year: formatCurrency(yearly),
            others: [
                { label: 'Per month', value: formatCurrency(yearly / 12) },
                { label: 'Every two weeks', value: formatCurrency(yearly / 26) },
                { label: 'Per week', value: formatCurrency(yearly / 52) }
            ]
        };
    }

    /** Where each dollar goes: the stacked bar and the table under it share these rows. */
    get breakdown() {
        const { takeHomeYearly, federalTax, socialSecurityTax, medicareTax } = this.pay;
        return [
            { key: 'take-home', label: 'Take-home pay', amount: takeHomeYearly },
            { key: 'federal', label: 'Federal income tax', amount: federalTax },
            { key: 'social-security', label: 'Social Security', amount: socialSecurityTax },
            { key: 'medicare', label: 'Medicare', amount: medicareTax }
        ].map((part) => {
            const percent = formatPercent((part.amount / this.salary) * 100);
            const value = formatCurrency(part.amount);
            return {
                key: part.key,
                label: part.label,
                value,
                percent,
                title: `${part.label}: ${value} (${percent})`,
                segmentClass: `segment fill-${part.key}`,
                swatchClass: `swatch fill-${part.key}`,
                style: `flex-grow: ${part.amount}`
            };
        });
    }

    get comparison() {
        const a = { gross: this.salary, ...this.pay };
        const b = { gross: this.otherSalary, ...calculatePay(this.otherSalary, this.taxConfig) };
        return [
            { label: 'Salary', field: 'gross' },
            { label: 'Total tax', field: 'totalTax' },
            { label: 'Take-home per year', field: 'takeHomeYearly' },
            { label: 'Take-home per month', field: 'takeHomeMonthly' }
        ].map(({ label, field }) => ({
            label,
            a: formatCurrency(a[field]),
            b: formatCurrency(b[field]),
            difference: this.signed(b[field] - a[field])
        }));
    }

    get comparisonSummary() {
        const difference = calculatePay(this.otherSalary, this.taxConfig).takeHomeMonthly - this.pay.takeHomeMonthly;
        if (Math.round(difference) === 0) return 'Both offers pay the same after tax.';
        const winner = difference > 0 ? 'B' : 'A';
        return `Offer ${winner} pays ${formatCurrency(Math.abs(difference))} more per month after tax.`;
    }

    get ratesNote() {
        return `Estimate using ${this.taxConfig.taxYear} federal rates for a single filer taking the standard deduction. State and local taxes, benefits and retirement contributions are not included.`;
    }

    signed(amount) {
        const rounded = Math.round(amount);
        if (rounded === 0) return '$0';
        return `${rounded > 0 ? '+' : '−'}${formatCurrency(Math.abs(rounded))}`;
    }

    handleSalaryChange(event) {
        this.salary = Number(event.detail.value) || 0;
        this.loadError = undefined;
    }

    handleOtherSalaryChange(event) {
        this.otherSalary = Number(event.detail.value) || 0;
    }

    handleToggleCompare() {
        this.isComparing = !this.isComparing;
    }

    handleReset() {
        this.salary = 0;
        this.otherSalary = 0;
        this.isComparing = false;
        this.loadError = undefined;
    }

    async handleSave() {
        const { federalTax, socialSecurityTax, medicareTax, takeHomeYearly, takeHomeMonthly } = this.pay;
        this.isSaving = true;
        try {
            await updateRecord({
                fields: {
                    Id: this.recordId,
                    [SALARY_FIELD.fieldApiName]: this.salary,
                    [FEDERAL_TAX_FIELD.fieldApiName]: federalTax,
                    [SOCIAL_SECURITY_TAX_FIELD.fieldApiName]: socialSecurityTax,
                    [MEDICARE_TAX_FIELD.fieldApiName]: medicareTax,
                    [TAKE_HOME_YEARLY_FIELD.fieldApiName]: takeHomeYearly,
                    [TAKE_HOME_MONTHLY_FIELD.fieldApiName]: takeHomeMonthly
                }
            });
            this.toast('Salary saved', 'The application now has these figures.', 'success');
        } catch (error) {
            this.toast("Couldn't save the salary", errorMessage(error), 'error');
        } finally {
            this.isSaving = false;
        }
    }

    toast(title, message, variant) {
        this.dispatchEvent(new ShowToastEvent({ title, message, variant }));
    }
}
