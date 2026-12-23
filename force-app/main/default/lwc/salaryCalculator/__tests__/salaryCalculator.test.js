import { createElement } from 'lwc';
import SalaryCalculator from 'c/salaryCalculator';
import { getRecord, updateRecord } from 'lightning/uiRecordApi';
import getActiveTaxConfiguration from '@salesforce/apex/TaxConfigurationService.getActiveTaxConfiguration';
import getApplicationsWithSalary from '@salesforce/apex/ApplicationAnalyticsService.getApplicationsWithSalary';
import { DEFAULT_TAX_CONFIG, calculatePay } from '../taxMath';

jest.mock(
    '@salesforce/apex/TaxConfigurationService.getActiveTaxConfiguration',
    () => {
        const { createApexTestWireAdapter } = require('@salesforce/sfdx-lwc-jest');
        return { default: createApexTestWireAdapter(jest.fn()) };
    },
    { virtual: true }
);

jest.mock(
    '@salesforce/apex/ApplicationAnalyticsService.getApplicationsWithSalary',
    () => {
        const { createApexTestWireAdapter } = require('@salesforce/sfdx-lwc-jest');
        return { default: createApexTestWireAdapter(jest.fn()) };
    },
    { virtual: true }
);

const APPLICATIONS = [100000, 110000, 90000, 95000, 105000].map((salary, index) => ({
    Id: `a${index}`,
    Company_Name__c: `Company ${index}`,
    Position_Title__c: 'Developer',
    Status__c: 'Applied',
    Salary__c: salary
}));

const flush = () => new Promise((resolve) => process.nextTick(resolve));

function create(props = {}) {
    const element = createElement('c-salary-calculator', { is: SalaryCalculator });
    Object.assign(element, props);
    document.body.appendChild(element);
    return element;
}

const $ = (element, selector) => element.shadowRoot.querySelector(selector);
const button = (element, label) =>
    [...element.shadowRoot.querySelectorAll('lightning-button')].find((item) => item.label === label);

function enter(element, selector, value) {
    $(element, selector).dispatchEvent(new CustomEvent('change', { detail: { value } }));
    return flush();
}

describe('taxMath', () => {
    it('applies the deduction, marginal brackets and payroll taxes', () => {
        // Taxable 83,900: 12,400 at 10%, 38,000 at 12%, 33,500 at 22%
        expect(calculatePay(100000, DEFAULT_TAX_CONFIG)).toEqual({
            federalTax: 13170,
            socialSecurityTax: 6200,
            medicareTax: 1450,
            totalTax: 20820,
            takeHomeYearly: 79180,
            takeHomeMonthly: 6598.33
        });
    });

    // JobApplicationTriggerTest.testTriggerAgreesWithSalaryCalculator asserts the same amounts
    // for saved records. Change both together. 75,010 lands on half a cent of Medicare tax.
    it.each([
        [75010, 61599.53],
        [100000, 79180],
        [120000, 93250],
        [200000, 148927]
    ])('matches the pay saved on a record for a salary of %d', (salary, takeHome) => {
        expect(calculatePay(salary, DEFAULT_TAX_CONFIG).takeHomeYearly).toBe(takeHome);
    });

    it('stops Social Security at the wage base', () => {
        expect(calculatePay(500000, DEFAULT_TAX_CONFIG).socialSecurityTax).toBe(11439);
    });

    it('charges no income tax below the standard deduction', () => {
        expect(calculatePay(16100, DEFAULT_TAX_CONFIG).federalTax).toBe(0);
    });
});

describe('c-salary-calculator', () => {
    afterEach(() => {
        document.body.replaceChildren();
        jest.clearAllMocks();
    });

    it('asks for a salary, then shows take-home pay', async () => {
        const element = create();
        expect($(element, '.empty')).not.toBeNull();
        await enter(element, '.salary', '100000');
        expect($(element, '.empty')).toBeNull();
        expect($(element, '.headline').textContent).toBe('$79,180');
    });

    it('recalculates with rates from custom metadata', async () => {
        const element = create();
        await enter(element, '.salary', '100000');
        getActiveTaxConfiguration.emit({ ...DEFAULT_TAX_CONFIG, taxYear: 2030, medicareRate: 0, socialSecurityRate: 0 });
        await flush();
        expect($(element, '.headline').textContent).toBe('$86,830');
        expect(element.shadowRoot.textContent).toContain('2030 federal rates');
    });

    it('compares a typed offer, highest take-home pay first', async () => {
        const element = create();
        await enter(element, '.salary', '100000');
        button(element, 'Add another offer').click();
        await flush();
        await enter(element, '.other-salary', '110000');
        const rows = [...element.shadowRoot.querySelectorAll('.comparison tbody tr')].map((row) => row.textContent);
        expect(rows[0]).toContain('Other offer');
        expect(rows[0]).toContain('Highest');
        expect(rows[1]).toContain('Salary entered above');
        expect(rows[1]).toContain('less a month');
    });

    it('compares up to four open applications without typing a salary', async () => {
        const element = create();
        getApplicationsWithSalary.emit(APPLICATIONS);
        await flush();
        const choices = () => [...element.shadowRoot.querySelectorAll('.choice')];
        choices()[0].click();
        await flush();
        expect($(element, '.comparison table')).toBeNull();
        choices()
            .slice(1, 4)
            .forEach((choice) => choice.click());
        await flush();
        expect(choices()[4].disabled).toBe(true);
        const names = [...element.shadowRoot.querySelectorAll('.comparison .offer-name')].map((name) => name.textContent);
        expect(names).toEqual(['Company 1', 'Company 0', 'Company 3', 'Company 2']);
    });

    it("leaves the record's own application out of the choices", async () => {
        const element = create({ recordId: 'a0' });
        getApplicationsWithSalary.emit(APPLICATIONS);
        await flush();
        expect(element.shadowRoot.querySelectorAll('.choice')).toHaveLength(4);
    });

    it('rejects a negative salary', async () => {
        const element = create();
        await enter(element, '.salary', '-5');
        expect($(element, '[role="alert"]').textContent).toContain('zero or more');
        expect($(element, '.headline')).toBeNull();
    });

    it('loads and saves the salary on a record', async () => {
        updateRecord.mockResolvedValue({});
        const toast = jest.fn();
        const element = create({ recordId: 'a00000000000001' });
        element.addEventListener('lightning__showtoast', toast);
        getRecord.emit({ fields: { Salary__c: { value: 100000 } } });
        await flush();
        button(element, 'Save to application').click();
        await flush();
        expect(updateRecord.mock.calls[0][0].fields).toMatchObject({
            Id: 'a00000000000001',
            Salary__c: 100000,
            Federal_Tax__c: 13170,
            Take_Home_Pay_Yearly__c: 79180
        });
        expect(toast.mock.calls[0][0].detail.variant).toBe('success');
    });

    it('keeps the results visible when saving fails', async () => {
        updateRecord.mockRejectedValue({ body: { message: 'Salary must be between $20,000 and $1,000,000.' } });
        const toast = jest.fn();
        const element = create({ recordId: 'a00000000000001' });
        element.addEventListener('lightning__showtoast', toast);
        await enter(element, '.salary', '15000');
        button(element, 'Save to application').click();
        await flush();
        await flush();
        expect(toast.mock.calls[0][0].detail.message).toContain('between $20,000');
        expect($(element, '.headline')).not.toBeNull();
    });
});
