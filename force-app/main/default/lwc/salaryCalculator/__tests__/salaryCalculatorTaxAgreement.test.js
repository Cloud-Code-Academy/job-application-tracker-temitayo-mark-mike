import { createElement } from 'lwc';
import { updateRecord } from 'lightning/uiRecordApi';
import SalaryCalculator from 'c/salaryCalculator';
import getActiveTaxConfiguration from '@salesforce/apex/TaxConfigurationService.getActiveTaxConfiguration';

jest.mock(
    '@salesforce/apex/TaxConfigurationService.getActiveTaxConfiguration',
    () => {
        const { createApexTestWireAdapter } = require('@salesforce/sfdx-lwc-jest');
        return { default: createApexTestWireAdapter(jest.fn()) };
    },
    { virtual: true }
);

jest.mock('lightning/uiRecordApi', () => {
    const { createLdsTestWireAdapter } = require('@salesforce/sfdx-lwc-jest');
    return {
        getRecord: createLdsTestWireAdapter(jest.fn()),
        updateRecord: jest.fn().mockResolvedValue({})
    };
});

// Same values as Tax_Configuration.Tax_Year_2025
const TAX_CONFIG_2025 = {
    standardDeduction: 15000,
    socialSecurityRate: 0.062,
    socialSecurityWageBase: 176100,
    medicareRate: 0.0145,
    taxBrackets: [
        { min: 0, max: 11925, rate: 0.1 },
        { min: 11925, max: 48475, rate: 0.12 },
        { min: 48475, max: 103350, rate: 0.22 },
        { min: 103350, max: 197300, rate: 0.24 },
        { min: 197300, max: 250525, rate: 0.32 },
        { min: 250525, max: 626350, rate: 0.35 },
        { min: 626350, max: 999999999, rate: 0.37 }
    ],
    source: 'Custom Metadata'
};

// The LWC half of JobApplicationTriggerTest.testTriggerAgreesWithSalaryCalculator,
// which asserts the same amounts for saved records. Change both together.
describe('c-salary-calculator agrees with the Job Application trigger', () => {
    beforeEach(() => {
        jest.useFakeTimers();
    });

    afterEach(() => {
        while (document.body.firstChild) {
            document.body.removeChild(document.body.firstChild);
        }
        jest.useRealTimers();
        jest.clearAllMocks();
    });

    async function clientSideTakeHome(config, salary) {
        const element = createElement('c-salary-calculator', { is: SalaryCalculator });
        element.recordId = 'a001234567890123';
        document.body.appendChild(element);
        getActiveTaxConfiguration.emit(config);
        await Promise.resolve();

        const input = element.shadowRoot.querySelector('lightning-input');
        input.value = String(salary);
        input.dispatchEvent(new CustomEvent('change'));
        jest.runAllTimers();
        await Promise.resolve();

        // Saving exposes the exact amounts; the page itself shows whole dollars
        [...element.shadowRoot.querySelectorAll('lightning-button')]
            .find((button) => button.label === 'Save to Record')
            .click();
        return updateRecord.mock.calls[0][0].fields.Take_Home_Pay_Yearly__c;
    }

    it.each([
        [75010, 61155.53],
        [100000, 78736],
        [120000, 92773],
        [200000, 148934.8]
    ])('salary %d gives take-home %d', async (salary, expected) => {
        expect(await clientSideTakeHome(TAX_CONFIG_2025, salary)).toBeCloseTo(expected, 2);
    });

    it('uses the configured values rather than its built-in defaults', async () => {
        const config = {
            ...TAX_CONFIG_2025,
            standardDeduction: 20000,
            socialSecurityWageBase: 50000,
            taxBrackets: [{ min: 0, max: 999999999, rate: 0.1 }]
        };
        // 100000 - 8000 federal - 3100 Social Security - 1450 Medicare
        expect(await clientSideTakeHome(config, 100000)).toBeCloseTo(87450, 2);
    });
});
