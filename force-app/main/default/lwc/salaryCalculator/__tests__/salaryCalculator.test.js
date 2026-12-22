import { createElement } from 'lwc';
import SalaryCalculator from 'c/salaryCalculator';
import { getRecord, updateRecord } from 'lightning/uiRecordApi';
import getActiveTaxConfiguration from '@salesforce/apex/TaxConfigurationService.getActiveTaxConfiguration';

jest.mock('@salesforce/apex/TaxConfigurationService.getActiveTaxConfiguration', () => {
    const { createApexTestWireAdapter } = require('@salesforce/sfdx-lwc-jest');
    return { default: createApexTestWireAdapter(jest.fn()) };
}, { virtual: true });

const flush = async () => {
    for (let i = 0; i < 5; i++) {
        // eslint-disable-next-line no-await-in-loop
        await Promise.resolve();
    }
};

describe('c-salary-calculator', () => {
    let element;
    const enter = async (name, value) => {
        const input = [...element.shadowRoot.querySelectorAll('lightning-input')].find((item) => item.name === name);
        input.dispatchEvent(new CustomEvent('change', { detail: { value } }));
        await flush();
    };
    const amounts = (offer = 'a') =>
        [...element.shadowRoot.querySelectorAll(`[data-offer="${offer}"] td:nth-child(2)`)].map((cell) => cell.textContent);

    beforeEach(() => {
        element = createElement('c-salary-calculator', { is: SalaryCalculator });
    });
    afterEach(() => {
        document.body.removeChild(element);
        jest.clearAllMocks();
    });

    it('calculates 2026 take-home pay', async () => {
        document.body.appendChild(element);
        await enter('salary', '100000');
        // Taxable 83,900: 1,240 + 4,560 + 7,370 = 13,170 federal
        expect(amounts()).toEqual(['$79,180', '$13,170', '$6,200', '$1,450']);
    });

    it('caps Social Security at the wage base', async () => {
        document.body.appendChild(element);
        await enter('salary', '300000');
        expect(amounts()[2]).toBe('$11,439');
    });

    it('uses the configured rates when they load', async () => {
        document.body.appendChild(element);
        getActiveTaxConfiguration.emit({
            taxYear: 2030,
            standardDeduction: 0,
            socialSecurityRate: 0,
            socialSecurityWageBase: 0,
            medicareRate: 0,
            taxBrackets: [{ min: 0, max: 999999999, rate: 0.5 }]
        });
        await enter('salary', '100000');
        expect(amounts()[0]).toBe('$50,000');
        expect(element.shadowRoot.querySelector('.assumptions').textContent).toContain('2030');
    });

    it('compares two offers after tax', async () => {
        document.body.appendChild(element);
        await enter('salary', '120000');
        await enter('compareSalary', '135000');
        expect(amounts('b')).toHaveLength(4);
        expect(element.shadowRoot.querySelector('[role="status"]').textContent).toBe(
            'The second offer pays $15,000 more, which is $10,289 more a year after tax ($857 a month).'
        );
    });

    it('rejects a negative salary', async () => {
        document.body.appendChild(element);
        await enter('salary', '-5');
        expect(element.shadowRoot.querySelector('[role="alert"]').textContent).toBe('Salary cannot be negative.');
        expect(amounts()).toHaveLength(0);
    });

    it('saves only the salary and lets the trigger work out the taxes', async () => {
        updateRecord.mockResolvedValue({});
        element.recordId = 'a01';
        document.body.appendChild(element);
        getRecord.emit({ id: 'a01', fields: { Salary__c: { value: 90000 } } });
        await flush();
        [...element.shadowRoot.querySelectorAll('lightning-button')]
            .find((button) => button.label === 'Save to application')
            .click();
        await flush();
        expect(updateRecord).toHaveBeenCalledWith({ fields: { Id: 'a01', Salary__c: 90000 } });
    });
});
