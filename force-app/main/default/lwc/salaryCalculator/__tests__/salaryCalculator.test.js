import { createElement } from 'lwc';
import SalaryCalculator from 'c/salaryCalculator';
import getActiveTaxConfiguration from '@salesforce/apex/TaxConfigurationService.getActiveTaxConfiguration';
import calculateSalaryBreakdown from '@salesforce/apex/SalaryCalculationService.calculateSalaryBreakdown';
import { getRecord, updateRecord } from 'lightning/uiRecordApi';

jest.mock(
    '@salesforce/apex/TaxConfigurationService.getActiveTaxConfiguration',
    () => {
        const { createApexTestWireAdapter } = require('@salesforce/sfdx-lwc-jest');
        return { default: createApexTestWireAdapter(jest.fn()) };
    },
    { virtual: true }
);
jest.mock('@salesforce/apex/SalaryCalculationService.calculateSalaryBreakdown', () => ({ default: jest.fn() }), { virtual: true });

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
const text = (element, selector) => element.shadowRoot.querySelector(selector)?.textContent;

afterEach(() => {
    while (document.body.firstChild) document.body.removeChild(document.body.firstChild);
    jest.clearAllMocks();
});

const DEBOUNCE = 350;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function create(props = {}) {
    const element = createElement('c-salary-calculator', { is: SalaryCalculator });
    Object.assign(element, props);
    document.body.appendChild(element);
    return element;
}
async function enterSalary(element, value) {
    const input = element.shadowRoot.querySelector('.salary-input');
    input.value = String(value);
    input.dispatchEvent(new CustomEvent('change'));
    await wait(DEBOUNCE);
}
const amount = (element, tax) => text(element, `.${tax} .tax-amount`);
const button = (element, label) =>
    [...element.shadowRoot.querySelectorAll('lightning-button')].find((b) => b.label === label);

describe('c-salary-calculator', () => {
    it('calculates 2026 taxes by default', async () => {
        const element = create();
        await enterSalary(element, 100000);
        // Taxable 83,900: 1,240 + 38,000 * 12% + 33,500 * 22%
        expect(amount(element, 'tax-federal')).toBe('$13,170');
        expect(amount(element, 'tax-ss')).toBe('$6,200');
        expect(amount(element, 'tax-medicare')).toBe('$1,450');
        expect(text(element, '.take-home-card.primary .take-home-value')).toBe('$79,180');
        expect(element.shadowRoot.querySelectorAll('.pay-segment')).toHaveLength(4);
    });

    it('stops Social Security at the wage base', async () => {
        const element = create();
        await enterSalary(element, 300000);
        expect(amount(element, 'tax-ss')).toBe('$11,439');
    });

    it('uses rates from Custom Metadata', async () => {
        const element = create();
        getActiveTaxConfiguration.emit({
            standardDeduction: 10000, socialSecurityRate: 0.05, socialSecurityWageBase: 50000, medicareRate: 0.01,
            taxBrackets: [{ min: 0, max: 999999999, rate: 0.1 }], taxYear: 2030, source: 'Custom Metadata'
        });
        await enterSalary(element, 60000);
        expect(amount(element, 'tax-federal')).toBe('$5,000');
        expect(amount(element, 'tax-ss')).toBe('$2,500');
        expect(text(element, '.config-info')).toContain('2030');
    });

    it('rejects a negative salary', async () => {
        const element = create();
        await enterSalary(element, -5);
        expect(text(element, '.error-banner')).toContain('cannot be negative');
    });

    it('uses server results in server mode', async () => {
        calculateSalaryBreakdown.mockResolvedValue({ federalTax: 1, socialSecurityTax: 2, medicareTax: 3, takeHomeYearly: 94, takeHomeMonthly: 8 });
        const element = create();
        element.shadowRoot.querySelector('lightning-radio-group')
            .dispatchEvent(new CustomEvent('change', { detail: { value: 'server' } }));
        await enterSalary(element, 100);
        expect(calculateSalaryBreakdown).toHaveBeenCalledWith({ salary: 100 });
        expect(amount(element, 'tax-federal')).toBe('$1');
    });

    it('compares offers and highlights the best', async () => {
        const element = create();
        expect(button(element, 'Add to Comparison').disabled).toBe(true);
        for (const salary of [100000, 120000]) {
            // eslint-disable-next-line no-await-in-loop
            await enterSalary(element, salary);
            button(element, 'Add to Comparison').click();
        }
        await flush();
        const rows = element.shadowRoot.querySelectorAll('.offer-table tbody tr');
        expect(rows).toHaveLength(2);
        expect(rows[1].className).toBe('offer-best');
        expect(rows[0].textContent).toContain('less per year');

        rows[1].querySelector('lightning-button-icon').click();
        await flush();
        expect(element.shadowRoot.querySelectorAll('.offer-table tbody tr')).toHaveLength(1);
        expect(text(element, '.offer-difference')).toBe('Highest');
    });

    it('clears everything on reset', async () => {
        const element = create();
        await enterSalary(element, 100000);
        button(element, 'Reset').click();
        await flush();
        expect(amount(element, 'tax-federal')).toBe('$0');
        expect(element.shadowRoot.querySelector('.pay-bar')).toBeNull();
    });

    it('loads the record salary and saves back to it', async () => {
        updateRecord.mockResolvedValue({});
        const element = create({ recordId: 'a1' });
        const field = (value) => ({ value });
        getRecord.emit({
            fields: {
                Salary__c: field(100000), Federal_Tax__c: field(null), Social_Security_Tax__c: field(null),
                Medicare_Tax__c: field(null), Take_Home_Pay_Yearly__c: field(null), Take_Home_Pay_Monthly__c: field(null)
            }
        });
        await flush();
        expect(amount(element, 'tax-federal')).toBe('$13,170');
        button(element, 'Save to Record').click();
        await flush();
        expect(updateRecord.mock.calls[0][0].fields.Id).toBe('a1');
    });
});
