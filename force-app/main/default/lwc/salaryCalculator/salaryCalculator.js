import { LightningElement, api, wire } from 'lwc';
import { getRecord, getFieldValue, updateRecord } from 'lightning/uiRecordApi';
import { ShowToastEvent } from 'lightning/platformShowToastEvent';
import getActiveTaxConfiguration from '@salesforce/apex/TaxConfigurationService.getActiveTaxConfiguration';
import getApplicationsWithSalary from '@salesforce/apex/ApplicationAnalyticsService.getApplicationsWithSalary';
import SALARY_FIELD from '@salesforce/schema/Job_Application__c.Salary__c';
import FEDERAL_TAX_FIELD from '@salesforce/schema/Job_Application__c.Federal_Tax__c';
import SOCIAL_SECURITY_TAX_FIELD from '@salesforce/schema/Job_Application__c.Social_Security_Tax__c';
import MEDICARE_TAX_FIELD from '@salesforce/schema/Job_Application__c.Medicare_Tax__c';
import TAKE_HOME_YEARLY_FIELD from '@salesforce/schema/Job_Application__c.Take_Home_Pay_Yearly__c';
import TAKE_HOME_MONTHLY_FIELD from '@salesforce/schema/Job_Application__c.Take_Home_Pay_Monthly__c';
import { errorMessage, formatCurrency, formatPercent } from 'c/jobUtils';
import { DEFAULT_TAX_CONFIG, calculatePay } from './taxMath';

const MAX_SALARY = 10000000;
const MAX_SELECTED = 4;

export default class SalaryCalculator extends LightningElement {
    @api recordId;

    taxConfig = DEFAULT_TAX_CONFIG;
    salary = 0;
    otherSalary = 0;
    isComparing = false;
    applications = [];
    selectedIds = [];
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

    // Without this list the calculator still works, just without the application comparison
    @wire(getApplicationsWithSalary)
    wiredApplications({ data }) {
        if (data) this.applications = data;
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

    /** Open applications to pick from. The record this calculator sits on is already the salary above. */
    get choices() {
        const isFull = this.selectedIds.length >= MAX_SELECTED;
        return this.applications
            .filter((app) => app.Id !== this.recordId)
            .map((app) => {
                const selected = this.selectedIds.includes(app.Id);
                return {
                    id: app.Id,
                    label: `${app.Company_Name__c}, ${formatCurrency(app.Salary__c)}`,
                    pressed: String(selected),
                    className: selected ? 'choice choice-selected' : 'choice',
                    disabled: isFull && !selected
                };
            });
    }

    get hasChoices() {
        return this.choices.length > 0;
    }

    get showComparison() {
        return !this.error && this.offers.length > 1;
    }

    get showComparisonCard() {
        return this.hasChoices || this.showComparison;
    }

    get offers() {
        const offers = [];
        if (this.salary > 0) offers.push({ id: 'entered', name: 'Salary entered above', salary: this.salary });
        if (this.isComparing && this.otherSalary > 0) {
            offers.push({ id: 'other', name: 'Other offer', salary: this.otherSalary });
        }
        this.applications
            .filter((app) => this.selectedIds.includes(app.Id))
            .forEach((app) => {
                offers.push({
                    id: app.Id,
                    name: app.Company_Name__c,
                    detail: `${app.Position_Title__c}, ${app.Status__c}`,
                    salary: app.Salary__c
                });
            });
        return offers;
    }

    get salaryValue() {
        return this.salary || '';
    }

    get otherSalaryValue() {
        return this.otherSalary || '';
    }

    get compareLabel() {
        return this.isComparing ? 'Remove other offer' : 'Add another offer';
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

    /** Highest take-home pay first */
    get comparison() {
        const rows = this.offers
            .map((offer) => ({ ...offer, pay: calculatePay(offer.salary, this.taxConfig) }))
            .sort((a, b) => b.pay.takeHomeYearly - a.pay.takeHomeYearly);
        const best = rows[0].pay.takeHomeMonthly;
        return rows.map(({ id, name, detail, salary, pay }) => {
            const gap = Math.round(best - pay.takeHomeMonthly);
            return {
                id,
                name,
                detail,
                salary: formatCurrency(salary),
                year: formatCurrency(pay.takeHomeYearly),
                month: formatCurrency(pay.takeHomeMonthly),
                gap: gap === 0 ? 'Highest' : `${formatCurrency(gap)} less a month`
            };
        });
    }

    get ratesNote() {
        return `Estimate using ${this.taxConfig.taxYear} federal rates for a single filer taking the standard deduction. State and local taxes, benefits and retirement contributions are not included.`;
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

    handleChoice(event) {
        const { id } = event.currentTarget.dataset;
        this.selectedIds = this.selectedIds.includes(id)
            ? this.selectedIds.filter((selected) => selected !== id)
            : [...this.selectedIds, id];
    }

    handleReset() {
        this.salary = 0;
        this.otherSalary = 0;
        this.isComparing = false;
        this.selectedIds = [];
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
