import { LightningElement, api, wire } from 'lwc';
import { getRecord, updateRecord } from 'lightning/uiRecordApi';
import { ShowToastEvent } from 'lightning/platformShowToastEvent';
import calculateSalaryBreakdown from '@salesforce/apex/SalaryCalculationService.calculateSalaryBreakdown';
import getActiveTaxConfiguration from '@salesforce/apex/TaxConfigurationService.getActiveTaxConfiguration';
import { formatCurrency, reduceError } from 'c/jobTrackerUtils';

// Job Application fields
import SALARY_FIELD from '@salesforce/schema/Job_Application__c.Salary__c';
import FEDERAL_TAX_FIELD from '@salesforce/schema/Job_Application__c.Federal_Tax__c';
import SOCIAL_SECURITY_TAX_FIELD from '@salesforce/schema/Job_Application__c.Social_Security_Tax__c';
import MEDICARE_TAX_FIELD from '@salesforce/schema/Job_Application__c.Medicare_Tax__c';
import TAKE_HOME_YEARLY_FIELD from '@salesforce/schema/Job_Application__c.Take_Home_Pay_Yearly__c';
import TAKE_HOME_MONTHLY_FIELD from '@salesforce/schema/Job_Application__c.Take_Home_Pay_Monthly__c';

const FIELDS = [
    SALARY_FIELD,
    FEDERAL_TAX_FIELD,
    SOCIAL_SECURITY_TAX_FIELD,
    MEDICARE_TAX_FIELD,
    TAKE_HOME_YEARLY_FIELD,
    TAKE_HOME_MONTHLY_FIELD
];

// Fallback tax constants — overridden at runtime by Custom Metadata (Tax_Configuration__mdt)
const DEFAULT_TAX_CONSTANTS = {
    STANDARD_DEDUCTION: 16100,
    SOCIAL_SECURITY_RATE: 0.062,
    SOCIAL_SECURITY_WAGE_BASE: 184500,
    MEDICARE_RATE: 0.0145,
    TAX_BRACKETS: [
        { min: 0, max: 12400, rate: 0.10 },
        { min: 12400, max: 50400, rate: 0.12 },
        { min: 50400, max: 105700, rate: 0.22 },
        { min: 105700, max: 201775, rate: 0.24 },
        { min: 201775, max: 256225, rate: 0.32 },
        { min: 256225, max: 640600, rate: 0.35 },
        { min: 640600, max: Infinity, rate: 0.37 }
    ]
};

const MAX_OFFERS = 4;

export default class SalaryCalculator extends LightningElement {
    @api recordId; // Job Application record ID
    
    // Tax configuration — loaded from Custom Metadata at runtime
    taxConfig = { ...DEFAULT_TAX_CONSTANTS };
    taxConfigSource = 'Default';
    
    // Component state
    salary = 0;
    federalTax = 0;
    socialSecurityTax = 0;
    medicareTax = 0;
    takeHomeYearly = 0;
    takeHomeMonthly = 0;
    isCalculating = false;
    calculationError = null;
    selectedMethod = 'client';
    taxYear;

    // Offer comparison
    offers = [];
    offerName = '';
    _nextOfferId = 1;
    _requestId = 0;

    // Calculation method options
    calculationMethods = [
        { label: 'Real-time (Client)', value: 'client' },
        { label: 'Precise (Server)', value: 'server' }
    ];

    // Wire tax configuration from Custom Metadata
    @wire(getActiveTaxConfiguration)
    wiredTaxConfig({ error, data }) {
        if (data) {
            this.taxConfig = {
                STANDARD_DEDUCTION: data.standardDeduction || DEFAULT_TAX_CONSTANTS.STANDARD_DEDUCTION,
                SOCIAL_SECURITY_RATE: data.socialSecurityRate || DEFAULT_TAX_CONSTANTS.SOCIAL_SECURITY_RATE,
                SOCIAL_SECURITY_WAGE_BASE: data.socialSecurityWageBase || DEFAULT_TAX_CONSTANTS.SOCIAL_SECURITY_WAGE_BASE,
                MEDICARE_RATE: data.medicareRate || DEFAULT_TAX_CONSTANTS.MEDICARE_RATE,
                TAX_BRACKETS: data.taxBrackets || DEFAULT_TAX_CONSTANTS.TAX_BRACKETS
            };
            this.taxConfigSource = data.source || 'Custom Metadata';
            this.taxYear = data.taxYear;
            // Recalculate if salary already loaded
            if (this.salary > 0) {
                this.calculateTakeHome();
            }
        } else if (error) {
            this.taxConfig = { ...DEFAULT_TAX_CONSTANTS };
        }
    }

    // Wire to get record data
    @wire(getRecord, { recordId: '$recordId', fields: FIELDS })
    wiredRecord({ error, data }) {
        if (data) {
            this.salary = data.fields.Salary__c.value || 0;
            this.federalTax = data.fields.Federal_Tax__c.value || 0;
            this.socialSecurityTax = data.fields.Social_Security_Tax__c.value || 0;
            this.medicareTax = data.fields.Medicare_Tax__c.value || 0;
            this.takeHomeYearly = data.fields.Take_Home_Pay_Yearly__c.value || 0;
            this.takeHomeMonthly = data.fields.Take_Home_Pay_Monthly__c.value || 0;
            
            // If salary exists but no calculations, calculate them
            if (this.salary > 0 && this.takeHomeYearly === 0) {
                this.calculateTakeHome();
            }
        } else if (error) {
            this.handleError('Error loading record data', error);
        }
    }

    // Computed properties for formatting
    get formattedFederalTax() {
        return formatCurrency(this.federalTax);
    }

    get formattedSocialSecurityTax() {
        return formatCurrency(this.socialSecurityTax);
    }

    get formattedMedicareTax() {
        return formatCurrency(this.medicareTax);
    }

    get formattedTotalTax() {
        const total = this.federalTax + this.socialSecurityTax + this.medicareTax;
        return formatCurrency(total);
    }

    get formattedYearlyTakeHome() {
        return formatCurrency(this.takeHomeYearly);
    }

    get formattedMonthlyTakeHome() {
        return formatCurrency(this.takeHomeMonthly);
    }

    get formattedBiWeeklyTakeHome() {
        return formatCurrency(this.takeHomeYearly / 26);
    }

    get formattedWeeklyTakeHome() {
        return formatCurrency(this.takeHomeYearly / 52);
    }

    // Tax percentages
    get federalTaxPercentage() {
        return this.salary > 0 ? ((this.federalTax / this.salary) * 100).toFixed(1) : '0.0';
    }

    get socialSecurityPercentage() {
        return this.salary > 0 ? ((this.socialSecurityTax / this.salary) * 100).toFixed(1) : '0.0';
    }

    get medicarePercentage() {
        return this.salary > 0 ? ((this.medicareTax / this.salary) * 100).toFixed(1) : '0.0';
    }

    get totalTaxPercentage() {
        const total = this.federalTax + this.socialSecurityTax + this.medicareTax;
        return this.salary > 0 ? ((total / this.salary) * 100).toFixed(1) : '0.0';
    }

    get isClientSideCalculation() {
        return this.selectedMethod === 'client';
    }

    get taxRateLabel() {
        return this.taxYear ? `${this.taxYear} US federal tax rates (single filer)` : `${this.taxConfigSource} tax rates`;
    }

    // Where each dollar goes: feeds the stacked bar and its legend
    get paySegments() {
        if (!(this.salary > 0)) return [];
        return [
            { key: 'take-home', label: 'Take-home', amount: this.takeHomeYearly },
            { key: 'federal', label: 'Federal tax', amount: this.federalTax },
            { key: 'social', label: 'Social Security', amount: this.socialSecurityTax },
            { key: 'medicare', label: 'Medicare', amount: this.medicareTax }
        ].map((segment) => {
            const share = (segment.amount / this.salary) * 100;
            const text = `${segment.label}: ${formatCurrency(segment.amount)} (${share.toFixed(1)}%)`;
            return {
                ...segment,
                text,
                share: `${share.toFixed(1)}%`,
                style: `flex-grow: ${share}`,
                barClass: `pay-segment segment-${segment.key}`,
                dotClass: `legend-dot segment-${segment.key}`
            };
        });
    }

    get hasPaySegments() {
        return this.paySegments.length > 0;
    }

    // Offer comparison
    get hasOffers() {
        return this.offers.length > 0;
    }

    get isAddOfferDisabled() {
        return !(this.salary > 0) || !!this.calculationError || this.offers.length >= MAX_OFFERS;
    }

    get offerHint() {
        return this.offers.length >= MAX_OFFERS
            ? `You can compare up to ${MAX_OFFERS} offers. Remove one to add another.`
            : 'Enter a salary above, name the offer, then add it to compare take-home pay.';
    }

    /** Offers are recalculated from their salary so they always use the rates currently loaded. */
    get comparedOffers() {
        const offers = this.offers.map((offer) => ({ ...offer, takeHome: this.estimateTakeHome(offer.salary) }));
        const best = Math.max(...offers.map((offer) => offer.takeHome));
        return offers.map((offer) => {
            const gap = best - offer.takeHome;
            const isBest = gap === 0;
            return {
                id: offer.id,
                name: offer.name,
                salary: formatCurrency(offer.salary),
                yearly: formatCurrency(offer.takeHome),
                monthly: formatCurrency(offer.takeHome / 12),
                isBest,
                difference: isBest ? 'Highest' : `${formatCurrency(gap)} less per year`,
                cssClass: isBest ? 'offer-best' : '',
                removeLabel: `Remove ${offer.name}`
            };
        });
    }

    estimateTakeHome(salary) {
        return salary - this.calculateFederalTax(salary)
            - this.calculateSocialSecurityTax(salary) - this.calculateMedicareTax(salary);
    }

    handleOfferNameChange(event) {
        this.offerName = event.target.value;
    }

    handleAddOffer() {
        if (this.isAddOfferDisabled) return;
        const id = String(this._nextOfferId++);
        const name = (this.offerName || '').trim() || `Offer ${id}`;
        this.offers = [...this.offers, { id, name, salary: this.salary }];
        this.offerName = '';
    }

    handleRemoveOffer(event) {
        const { id } = event.currentTarget.dataset;
        this.offers = this.offers.filter((offer) => offer.id !== id);
    }

    disconnectedCallback() {
        clearTimeout(this.calculationTimeout);
    }

    // Event handlers
    handleSalaryChange(event) {
        this.salary = parseFloat(event.target.value) || 0;
        this.calculationError = null;
        
        // Validate input
        if (this.salary < 0) {
            this.calculationError = 'Salary cannot be negative';
            return;
        }
        
        if (this.salary > 10000000) {
            this.calculationError = 'Salary amount seems unusually high';
            return;
        }

        // Debounced calculation
        this.debounceCalculation();
    }

    handleMethodChange(event) {
        this.selectedMethod = event.detail.value;
        if (this.salary > 0) {
            this.calculateTakeHome();
        }
    }

    handleReset() {
        clearTimeout(this.calculationTimeout);
        this._requestId++;
        this.salary = 0;
        this.federalTax = 0;
        this.socialSecurityTax = 0;
        this.medicareTax = 0;
        this.takeHomeYearly = 0;
        this.takeHomeMonthly = 0;
        this.calculationError = null;
    }

    async handleSaveToRecord() {
        if (!this.recordId) {
            this.showToast('Error', 'No record ID available', 'error');
            return;
        }

        try {
            this.isCalculating = true;
            
            const fields = {};
            fields.Id = this.recordId;
            fields[SALARY_FIELD.fieldApiName] = this.salary;
            fields[FEDERAL_TAX_FIELD.fieldApiName] = this.federalTax;
            fields[SOCIAL_SECURITY_TAX_FIELD.fieldApiName] = this.socialSecurityTax;
            fields[MEDICARE_TAX_FIELD.fieldApiName] = this.medicareTax;
            fields[TAKE_HOME_YEARLY_FIELD.fieldApiName] = this.takeHomeYearly;
            fields[TAKE_HOME_MONTHLY_FIELD.fieldApiName] = this.takeHomeMonthly;

            await updateRecord({ fields });
            
            this.showToast('Success', 'Salary calculations saved to record', 'success');
            
        } catch (error) {
            this.handleError('Error saving to record', error);
        } finally {
            this.isCalculating = false;
        }
    }

    // Calculation methods
    debounceCalculation() {
        clearTimeout(this.calculationTimeout);
        
        // Set new timeout for debounced calculation
        // eslint-disable-next-line @lwc/lwc/no-async-operation
        this.calculationTimeout = setTimeout(() => {
            this.calculateTakeHome();
        }, 300); // 300ms debounce
    }

    async calculateTakeHome() {
        if (this.salary <= 0) {
            this.resetCalculations();
            return;
        }

        try {
            this.isCalculating = true;
            this.calculationError = null;

            if (this.selectedMethod === 'client') {
                this.calculateClientSide();
            } else {
                await this.calculateServerSide();
            }
        } catch (error) {
            this.handleError('Calculation error', error);
        } finally {
            this.isCalculating = false;
        }
    }

    calculateClientSide() {
        // Client-side calculation using JavaScript
        this.federalTax = this.calculateFederalTax(this.salary);
        this.socialSecurityTax = this.calculateSocialSecurityTax(this.salary);
        this.medicareTax = this.calculateMedicareTax(this.salary);
        
        const totalTax = this.federalTax + this.socialSecurityTax + this.medicareTax;
        this.takeHomeYearly = this.salary - totalTax;
        this.takeHomeMonthly = this.takeHomeYearly / 12;
    }

    async calculateServerSide() {
        // Server-side calculation using Apex
        const requestId = ++this._requestId;
        const result = await calculateSalaryBreakdown({ salary: this.salary });
        // A newer salary was entered while this request was in flight
        if (requestId !== this._requestId) return;
        
        this.federalTax = result.federalTax || 0;
        this.socialSecurityTax = result.socialSecurityTax || 0;
        this.medicareTax = result.medicareTax || 0;
        this.takeHomeYearly = result.takeHomeYearly || 0;
        this.takeHomeMonthly = result.takeHomeMonthly || 0;
    }

    // Tax calculation methods (client-side) — uses runtime taxConfig from Custom Metadata
    calculateFederalTax(grossSalary) {
        const taxableIncome = Math.max(0, grossSalary - this.taxConfig.STANDARD_DEDUCTION);
        
        if (taxableIncome <= 0) return 0;
        
        let totalTax = 0;
        let remainingIncome = taxableIncome;
        
        for (const bracket of this.taxConfig.TAX_BRACKETS) {
            if (remainingIncome <= 0) break;
            
            const bracketWidth = bracket.max - bracket.min;
            const taxableInBracket = Math.min(remainingIncome, bracketWidth);
            
            if (taxableIncome > bracket.min) {
                totalTax += taxableInBracket * bracket.rate;
                remainingIncome -= taxableInBracket;
            }
        }
        
        return Math.round(totalTax * 100) / 100; // Round to 2 decimal places
    }

    calculateSocialSecurityTax(grossSalary) {
        const taxableWages = Math.min(grossSalary, this.taxConfig.SOCIAL_SECURITY_WAGE_BASE);
        return Math.round(taxableWages * this.taxConfig.SOCIAL_SECURITY_RATE * 100) / 100;
    }

    calculateMedicareTax(grossSalary) {
        return Math.round(grossSalary * this.taxConfig.MEDICARE_RATE * 100) / 100;
    }

    // Utility methods
    resetCalculations() {
        this.federalTax = 0;
        this.socialSecurityTax = 0;
        this.medicareTax = 0;
        this.takeHomeYearly = 0;
        this.takeHomeMonthly = 0;
    }

    handleError(title, error) {
        this.calculationError = reduceError(error);
        this.showToast(title, this.calculationError, 'error');
    }

    showToast(title, message, variant) {
        this.dispatchEvent(new ShowToastEvent({
            title,
            message,
            variant
        }));
    }
}