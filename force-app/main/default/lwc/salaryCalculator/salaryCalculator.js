import { LightningElement, api, wire } from 'lwc';
import { getRecord, updateRecord } from 'lightning/uiRecordApi';
import { ShowToastEvent } from 'lightning/platformShowToastEvent';
import getActiveTaxConfiguration from '@salesforce/apex/TaxConfigurationService.getActiveTaxConfiguration';
import getOpenApplications from '@salesforce/apex/ApplicationAnalyticsService.getOpenApplications';
import SALARY_FIELD from '@salesforce/schema/Job_Application__c.Salary__c';
import { DEFAULT_TAX_CONFIG, calculateTakeHome, errorMessage, formatCurrency, formatPercent } from 'c/trackerUtils';

const MAX_SALARY = 10000000;
const MAX_COMPARED = 4;
const DEFAULT_COMPARED = 3;
// The closer an application is to an offer, the more useful it is to compare
const COMPARE_PRIORITY = ['Negotiating', 'Interviewing', 'Applied', 'Applying', 'Saved'];

export default class SalaryCalculator extends LightningElement {
    @api recordId;

    maxCompared = MAX_COMPARED;
    salary = null;
    savedSalary = null;
    isSaving = false;
    taxConfig = DEFAULT_TAX_CONFIG;
    applications = [];
    applicationsError = null;
    selectedIds = [];

    @wire(getActiveTaxConfiguration)
    handleTaxConfig({ data }) {
        // On error the built-in rates stay in place, and the footnote shows which year they are for
        if (data) {
            this.taxConfig = { ...DEFAULT_TAX_CONFIG, ...data };
        }
    }

    @wire(getRecord, { recordId: '$recordId', fields: [SALARY_FIELD] })
    handleRecord({ data, error }) {
        if (data) {
            this.savedSalary = data.fields.Salary__c.value;
            this.salary = this.savedSalary;
        } else if (error) {
            this.toast("Couldn't load this application's salary", errorMessage(error), 'error');
        }
    }

    @wire(getOpenApplications)
    handleApplications({ data, error }) {
        if (data) {
            const rank = (record) => COMPARE_PRIORITY.indexOf(record.Status__c);
            this.applications = data.filter((record) => record.Salary__c > 0).sort((a, b) => rank(a) - rank(b));
            this.selectedIds = this.applications.slice(0, DEFAULT_COMPARED).map((record) => record.Id);
            this.applicationsError = null;
        } else if (error) {
            this.applicationsError = errorMessage(error);
        }
    }

    get salaryError() {
        if (this.salary < 0) return "Salary can't be negative.";
        if (this.salary > MAX_SALARY) return `Enter a salary up to ${formatCurrency(MAX_SALARY)}.`;
        return null;
    }

    get hasResult() {
        return this.salary > 0 && !this.salaryError;
    }

    get cannotSave() {
        return this.isSaving || !this.hasResult || this.salary === this.savedSalary;
    }

    get taxYear() {
        return String(this.taxConfig.taxYear);
    }

    get result() {
        return calculateTakeHome(this.salary, this.taxConfig);
    }

    get yearly() {
        return formatCurrency(this.result.takeHomeYearly);
    }

    get intervals() {
        const yearly = this.result.takeHomeYearly;
        return [
            { label: 'Six months', amount: formatCurrency(yearly / 2) },
            { label: 'Month', amount: formatCurrency(yearly / 12) },
            { label: 'Two weeks', amount: formatCurrency(yearly / 26) },
            { label: 'Week', amount: formatCurrency(yearly / 52) }
        ];
    }

    get taxes() {
        const { gross, federalTax, socialSecurityTax, medicareTax, totalTax } = this.result;
        const line = (label, amount, cssClass = '') => ({
            label,
            cssClass,
            amount: formatCurrency(amount),
            share: formatPercent((amount / gross) * 100)
        });
        return [
            line('Federal income tax', federalTax),
            line('Social Security', socialSecurityTax),
            line('Medicare', medicareTax),
            line('Total', totalTax, 'total')
        ];
    }

    get hasApplications() {
        return this.applications.length > 0;
    }

    get applicationChips() {
        const isFull = this.selectedIds.length >= MAX_COMPARED;
        return this.applications.map((record) => {
            const isSelected = this.selectedIds.includes(record.Id);
            return {
                id: record.Id,
                label: `${record.Company_Name__c}, ${record.Status__c.toLowerCase()}`,
                pressed: String(isSelected),
                disabled: isFull && !isSelected
            };
        });
    }

    get hasOffers() {
        return this.selectedIds.length > 0;
    }

    get offers() {
        const offers = this.applications
            .filter((record) => this.selectedIds.includes(record.Id))
            .map((record) => ({ record, pay: calculateTakeHome(record.Salary__c, this.taxConfig) }))
            .sort((a, b) => b.pay.takeHomeYearly - a.pay.takeHomeYearly);
        const best = offers.length ? offers[0].pay.takeHomeYearly / 12 : 0;

        return offers.map(({ record, pay }, index) => {
            const monthly = pay.takeHomeYearly / 12;
            const gap = Math.round(best - monthly);
            let gapLabel = `${formatCurrency(gap)} less a month`;
            if (index === 0) {
                gapLabel = 'Highest';
            } else if (gap === 0) {
                gapLabel = 'Same';
            }
            return {
                id: record.Id,
                company: record.Company_Name__c,
                position: record.Position_Title__c,
                salary: formatCurrency(record.Salary__c),
                rate: formatPercent(pay.effectiveRate),
                monthly: formatCurrency(monthly),
                gap: gapLabel
            };
        });
    }

    handleSalaryChange(event) {
        const { value } = event.detail;
        this.salary = value === '' || value === null || value === undefined ? null : Number(value);
    }

    handleToggleApplication(event) {
        const { id } = event.currentTarget.dataset;
        if (this.selectedIds.includes(id)) {
            this.selectedIds = this.selectedIds.filter((selected) => selected !== id);
        } else if (this.selectedIds.length < MAX_COMPARED) {
            this.selectedIds = [...this.selectedIds, id];
        }
    }

    handleReset() {
        this.salary = this.savedSalary;
    }

    async handleSave() {
        this.isSaving = true;
        try {
            // The Job Application trigger recalculates the tax and take-home fields from the salary
            await updateRecord({ fields: { Id: this.recordId, Salary__c: this.salary } });
            this.savedSalary = this.salary;
            this.toast('Salary saved', 'Take-home pay on the application was updated too.', 'success');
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
