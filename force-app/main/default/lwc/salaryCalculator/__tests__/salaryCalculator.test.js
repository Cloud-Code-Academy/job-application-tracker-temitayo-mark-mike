import { createElement } from 'lwc';
import SalaryCalculator from 'c/salaryCalculator';
import { getRecord, updateRecord } from 'lightning/uiRecordApi';
import getActiveTaxConfiguration from '@salesforce/apex/TaxConfigurationService.getActiveTaxConfiguration';
import getOpenApplications from '@salesforce/apex/ApplicationAnalyticsService.getOpenApplications';

jest.mock('@salesforce/apex/TaxConfigurationService.getActiveTaxConfiguration', () => {
    const { createApexTestWireAdapter } = require('@salesforce/sfdx-lwc-jest');
    return { default: createApexTestWireAdapter(jest.fn()) };
}, { virtual: true });
jest.mock('@salesforce/apex/ApplicationAnalyticsService.getOpenApplications', () => {
    const { createApexTestWireAdapter } = require('@salesforce/sfdx-lwc-jest');
    return { default: createApexTestWireAdapter(jest.fn()) };
}, { virtual: true });
jest.mock('lightning/uiRecordApi', () => {
    const { createLdsTestWireAdapter } = require('@salesforce/sfdx-lwc-jest');
    return {
        getRecord: createLdsTestWireAdapter(jest.fn()),
        updateRecord: jest.fn(() => Promise.resolve()),
        createRecord: jest.fn(() => Promise.resolve({ id: '1' }))
    };
});
jest.mock('@salesforce/apex', () => ({ refreshApex: jest.fn(() => Promise.resolve()) }), { virtual: true });
const flush = () => new Promise((resolve) => setImmediate(resolve));
const query = (element, selector) => element.shadowRoot.querySelector(selector);
const queryAll = (element, selector) => [...element.shadowRoot.querySelectorAll(selector)];
const text = (element) => element.shadowRoot.textContent;

const APPLICATIONS = [
    ['a01', 'Acme', 'Applied', 100000],
    ['a02', 'Globex', 'Negotiating', 120000],
    ['a03', 'Initech', 'Saved', undefined]
].map(([Id, Company_Name__c, Status__c, Salary__c]) => ({
    Id,
    Company_Name__c,
    Position_Title__c: 'Developer',
    Status__c,
    Salary__c
}));

describe('c-salary-calculator', () => {

    afterEach(() => {
        while (document.body.firstChild) {
            document.body.removeChild(document.body.firstChild);
        }
        jest.clearAllMocks();
    });

    async function render(recordId) {
        const element = createElement('c-salary-calculator', { is: SalaryCalculator });
        element.recordId = recordId;
        document.body.appendChild(element);
        getOpenApplications.emit(APPLICATIONS);
        await flush();
        return element;
    }

    async function enterSalary(element, value) {
        query(element, 'lightning-input').dispatchEvent(new CustomEvent('change', { detail: { value } }));
        await flush();
    }

    it('shows take-home pay as you type', async () => {
        const element = await render();
        expect(query(element, '.yearly')).toBeNull();
        await enterSalary(element, '100000');
        expect(query(element, '.yearly').textContent).toBe('$79,180');
        expect(text(element)).toContain('Six months');
    });

    it('uses the configured tax year', async () => {
        const element = await render();
        await enterSalary(element, '100000');
        getActiveTaxConfiguration.emit({ taxYear: 2030, standardDeduction: 200000 });
        await flush();
        expect(query(element, '.yearly').textContent).toBe('$92,350');
        expect(text(element)).toContain('2030');
    });

    it('explains a salary it cannot use', async () => {
        const element = await render();
        await enterSalary(element, '-5');
        expect(query(element, '[role="alert"]').textContent).toBe("Salary can't be negative.");
        expect(query(element, '.yearly')).toBeNull();
    });

    it('compares open applications that have a salary', async () => {
        const element = await render();
        expect(queryAll(element, '.chip')).toHaveLength(2);
        const rows = queryAll(element, '.offers tbody tr').map((row) => row.textContent);
        expect(rows[0]).toContain('Globex');
        expect(rows[0]).toContain('Highest');
        expect(rows[1]).toContain('less a month');

        query(element, '.chip[data-id="a02"]').click();
        await flush();
        expect(queryAll(element, '.offers tbody tr')).toHaveLength(1);
    });

    it('saves only the salary, leaving the trigger to work out the taxes', async () => {
        const element = await render('a01');
        getRecord.emit({ id: 'a01', fields: { Salary__c: { value: 100000 } } });
        await flush();
        await enterSalary(element, '110000');
        queryAll(element, 'lightning-button')
            .find((button) => button.label === 'Save salary to application')
            .click();
        await flush();
        expect(updateRecord).toHaveBeenCalledWith({ fields: { Id: 'a01', Salary__c: 110000 } });
    });
});
