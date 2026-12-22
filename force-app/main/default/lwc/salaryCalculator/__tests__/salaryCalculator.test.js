import { createElement } from 'lwc';
import { getRecord, updateRecord } from 'lightning/uiRecordApi';
import SalaryCalculator from 'c/salaryCalculator';
import calculateSalaryBreakdown from '@salesforce/apex/SalaryCalculationService.calculateSalaryBreakdown';
import getActiveTaxConfiguration from '@salesforce/apex/TaxConfigurationService.getActiveTaxConfiguration';

jest.mock(
    '@salesforce/apex/SalaryCalculationService.calculateSalaryBreakdown',
    () => ({ default: jest.fn() }),
    { virtual: true }
);
jest.mock(
    '@salesforce/apex/TaxConfigurationService.getActiveTaxConfiguration',
    () => {
        const { createApexTestWireAdapter } = require('@salesforce/sfdx-lwc-jest');
        return { default: createApexTestWireAdapter(jest.fn()) };
    },
    { virtual: true }
);

const flushPromises = async () => {
    for (let i = 0; i < 5; i++) {
        // eslint-disable-next-line no-await-in-loop
        await Promise.resolve();
    }
};

describe('c-salary-calculator', () => {
    let element;

    beforeEach(() => {
        jest.useFakeTimers();
        updateRecord.mockResolvedValue({});
        element = createElement('c-salary-calculator', { is: SalaryCalculator });
        element.recordId = 'a00000000000001';
        document.body.appendChild(element);
    });

    afterEach(() => {
        document.body.removeChild(element);
        jest.useRealTimers();
        jest.clearAllMocks();
    });

    const queryAll = (selector) => [...element.shadowRoot.querySelectorAll(selector)];
    const enterSalary = async (value) => {
        const input = element.shadowRoot.querySelector('lightning-input');
        input.value = String(value);
        input.dispatchEvent(new CustomEvent('change'));
        jest.runAllTimers();
        await flushPromises();
    };
    const click = async (label) => {
        queryAll('lightning-button').find((button) => button.label === label).click();
        await flushPromises();
    };
    // Reads what the user sees: { 'Per Year': '$78,736', ... }
    const shown = (card, label, value) => Object.fromEntries(
        queryAll(card).map((node) => [node.querySelector(label).textContent, node.querySelector(value).textContent])
    );
    const takeHome = () => shown('.take-home-card', '.take-home-label', '.take-home-value');
    const taxes = () => shown('.tax-card', '.tax-label', '.tax-amount');

    it('works out taxes and take-home pay for 100,000 with 2025 rates', async () => {
        await enterSalary(100000);

        // 85,000 taxable: 1,192.50 + 4,386.00 + 8,035.50
        expect(taxes()).toEqual({
            'Federal Tax': '$13,614',
            'Social Security': '$6,200',
            Medicare: '$1,450',
            'Total Taxes': '$21,264'
        });
        expect(takeHome()).toEqual({
            'Per Year': '$78,736',
            'Six Months': '$39,368',
            'Per Month': '$6,561',
            'Bi-Weekly': '$3,028',
            'Per Week': '$1,514'
        });
    });

    it('stops charging Social Security above the wage base', async () => {
        await enterSalary(300000);
        expect(taxes()['Social Security']).toBe('$10,918');
    });

    it('charges no federal tax below the standard deduction', async () => {
        await enterSalary(15000);
        expect(taxes()['Federal Tax']).toBe('$0');
    });

    it('recalculates when the tax configuration arrives', async () => {
        await enterSalary(100000);
        getActiveTaxConfiguration.emit({
            standardDeduction: 20000,
            taxBrackets: [{ min: 0, max: 999999999, rate: 0.1 }],
            source: 'Custom Metadata'
        });
        await flushPromises();
        expect(taxes()['Federal Tax']).toBe('$8,000');
    });

    it('uses the Apex result in server mode', async () => {
        calculateSalaryBreakdown.mockResolvedValue({
            federalTax: 15000, socialSecurityTax: 6200, medicareTax: 1450, takeHomeYearly: 77350, takeHomeMonthly: 6445.83
        });
        await enterSalary(100000);
        element.shadowRoot.querySelector('lightning-radio-group').dispatchEvent(
            new CustomEvent('change', { detail: { value: 'server' } })
        );
        await flushPromises();

        expect(calculateSalaryBreakdown).toHaveBeenCalledWith({ salary: 100000 });
        expect(takeHome()['Per Year']).toBe('$77,350');
    });

    it.each([
        [-1000, 'Salary cannot be negative'],
        [15000000, 'Salary amount seems unusually high']
    ])('rejects a salary of %d', async (salary, message) => {
        await enterSalary(salary);
        expect(element.shadowRoot.querySelector('.error-banner span').textContent).toBe(message);
        expect(queryAll('.take-home-card')).toHaveLength(0);
    });

    it('starts from the salary on the record', async () => {
        getRecord.emit({
            fields: {
                Salary__c: { value: 85000 },
                Federal_Tax__c: { value: 12000 },
                Social_Security_Tax__c: { value: 5270 },
                Medicare_Tax__c: { value: 1232.5 },
                Take_Home_Pay_Yearly__c: { value: 66497.5 },
                Take_Home_Pay_Monthly__c: { value: 5541.46 }
            }
        });
        await flushPromises();
        expect(element.shadowRoot.querySelector('lightning-input').value).toBe(85000);
        expect(taxes()['Federal Tax']).toBe('$12,000');
    });

    it('saves the salary to the record', async () => {
        await enterSalary(100000);
        await click('Save to Record');
        expect(updateRecord.mock.calls[0][0].fields).toMatchObject({ Id: 'a00000000000001', Salary__c: 100000 });
    });

    it('clears everything on reset', async () => {
        await enterSalary(100000);
        await click('Reset');
        expect(new Set(Object.values(takeHome()))).toEqual(new Set(['$0']));
    });
});
