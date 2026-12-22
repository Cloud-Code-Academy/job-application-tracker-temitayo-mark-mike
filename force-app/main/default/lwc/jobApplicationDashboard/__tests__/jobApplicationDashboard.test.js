import { createElement } from 'lwc';
import JobApplicationDashboard from 'c/jobApplicationDashboard';
import { refreshApex } from '@salesforce/apex';
import getJobApplicationStats from '@salesforce/apex/ApplicationAnalyticsService.getJobApplicationStats';
import getRecentApplications from '@salesforce/apex/ApplicationAnalyticsService.getRecentApplications';

jest.mock('@salesforce/apex/ApplicationAnalyticsService.getJobApplicationStats', () => {
    const { createApexTestWireAdapter } = require('@salesforce/sfdx-lwc-jest');
    return { default: createApexTestWireAdapter(jest.fn()) };
}, { virtual: true });
jest.mock('@salesforce/apex/ApplicationAnalyticsService.getRecentApplications', () => {
    const { createApexTestWireAdapter } = require('@salesforce/sfdx-lwc-jest');
    return { default: createApexTestWireAdapter(jest.fn()) };
}, { virtual: true });
jest.mock('@salesforce/apex', () => ({ refreshApex: jest.fn(() => Promise.resolve()) }), { virtual: true });
const flush = () => new Promise((resolve) => setImmediate(resolve));
const query = (element, selector) => element.shadowRoot.querySelector(selector);
const queryAll = (element, selector) => [...element.shadowRoot.querySelectorAll(selector)];
const text = (element) => element.shadowRoot.textContent;

const STATS = {
    totalApplications: 5,
    activeApplications: 4,
    submittedApplications: 4,
    interviewRate: 25,
    averageSalary: 90000,
    minSalary: 80000,
    maxSalary: 100000,
    statusBreakdown: [{ label: 'Applied', count: 5 }]
};

describe('c-job-application-dashboard', () => {

    afterEach(() => {
        while (document.body.firstChild) {
            document.body.removeChild(document.body.firstChild);
        }
        jest.clearAllMocks();
    });

    async function render(stats = STATS) {
        const element = createElement('c-job-application-dashboard', { is: JobApplicationDashboard });
        document.body.appendChild(element);
        getJobApplicationStats.emit(stats);
        getRecentApplications.emit([
            { Id: 'a01', Company_Name__c: 'Acme', Position_Title__c: 'Developer', Status__c: 'Applied' }
        ]);
        await flush();
        return element;
    }

    it('shows statistics and recent applications', async () => {
        const element = await render();
        expect(queryAll(element, '.stat')).toHaveLength(4);
        expect(text(element)).toContain('25%');
        expect(query(element, '.link[data-id="a01"]').textContent).toBe('Acme');
    });

    it('asks for the chosen timeframe', async () => {
        const element = await render();
        query(element, 'lightning-combobox').dispatchEvent(new CustomEvent('change', { detail: { value: '7' } }));
        await flush();
        expect(getJobApplicationStats.getLastConfig()).toEqual({ timeframeDays: '7' });
    });

    it('refreshes both lists', async () => {
        const element = await render();
        query(element, 'lightning-button-icon').click();
        await flush();
        expect(refreshApex).toHaveBeenCalledTimes(2);
    });

    it('suggests a longer timeframe when there is nothing to show', async () => {
        const element = await render({ totalApplications: 0 });
        expect(text(element)).toContain('Try a longer timeframe');
    });

    it('shows an error panel when statistics fail', async () => {
        const element = createElement('c-job-application-dashboard', { is: JobApplicationDashboard });
        document.body.appendChild(element);
        getJobApplicationStats.error({ message: 'Server error' });
        await flush();
        expect(query(element, 'c-error-panel')).not.toBeNull();
    });
});
