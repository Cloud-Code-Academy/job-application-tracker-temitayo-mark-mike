import { createElement } from 'lwc';
import ApplicationAnalyticsDashboard from 'c/applicationAnalyticsDashboard';
import { updateRecord } from 'lightning/uiRecordApi';
import { refreshApex } from '@salesforce/apex';
import getApplicationTrends from '@salesforce/apex/ApplicationAnalyticsService.getApplicationTrends';
import getApplicationAnalytics from '@salesforce/apex/ApplicationAnalyticsService.getApplicationAnalytics';

jest.mock(
    '@salesforce/apex/ApplicationAnalyticsService.getApplicationAnalytics',
    () => {
        const { createApexTestWireAdapter } = require('@salesforce/sfdx-lwc-jest');
        return { default: createApexTestWireAdapter(jest.fn()) };
    },
    { virtual: true }
);
jest.mock(
    '@salesforce/apex/ApplicationAnalyticsService.getApplicationTrends',
    () => {
        const { createApexTestWireAdapter } = require('@salesforce/sfdx-lwc-jest');
        return { default: createApexTestWireAdapter(jest.fn()) };
    },
    { virtual: true }
);
jest.mock('@salesforce/apex', () => ({ refreshApex: jest.fn(() => Promise.resolve()) }), { virtual: true });

const stage = (name, applications = []) => ({ name, count: applications.length, applications });
const DATA = {
    totalApplications: 2,
    activeApplications: 2,
    submittedApplications: 2,
    interviewRate: 33.33333333,
    successRate: 0,
    averageSalary: 100000,
    minSalary: 90000,
    maxSalary: 110000,
    pipeline: [
        stage('Saved'),
        stage('Applying'),
        stage('Applied', [
            { id: 'a1', company: 'Acme, "Inc"', position: 'Developer', applicationDate: '2026-03-01', salary: 90000 }
        ]),
        stage('Interviewing', [{ id: 'a2', company: 'Globex', position: 'Architect', salary: 110000 }]),
        stage('Negotiating'),
        stage('Accepted'),
        stage('Closed')
    ]
};

const flush = () => new Promise((resolve) => setTimeout(resolve));

async function create(data = DATA) {
    const element = createElement('c-application-analytics-dashboard', { is: ApplicationAnalyticsDashboard });
    document.body.appendChild(element);
    getApplicationAnalytics.emit(data);
    await flush();
    return element;
}

const column = (element, status) => element.shadowRoot.querySelector(`section[data-status="${status}"]`);
const card = (element, id) => element.shadowRoot.querySelector(`article[data-id="${id}"]`);

function drag(target, type) {
    const event = new CustomEvent(type, { bubbles: true, cancelable: true });
    event.dataTransfer = { setData: jest.fn() };
    target.dispatchEvent(event);
    return event;
}

describe('c-application-analytics-dashboard', () => {
    afterEach(() => {
        document.body.replaceChildren();
        jest.clearAllMocks();
    });

    it('rounds rates and shows every stage', async () => {
        const element = await create();
        expect(element.shadowRoot.querySelector('.stats').textContent).toContain('33.3%');
        expect(element.shadowRoot.querySelectorAll('.stage')).toHaveLength(7);
        expect(card(element, 'a1').textContent).toContain('Applied Mar 1');
    });

    it('saves the new status when a card is dropped on an allowed stage', async () => {
        updateRecord.mockResolvedValue({});
        const element = await create();
        drag(card(element, 'a2'), 'dragstart');
        await flush();
        expect(drag(column(element, 'Negotiating'), 'dragover').defaultPrevented).toBe(true);
        drag(column(element, 'Negotiating'), 'drop');
        await flush();
        expect(updateRecord).toHaveBeenCalledWith({ fields: { Id: 'a2', Status__c: 'Negotiating' } });
        expect(refreshApex).toHaveBeenCalledTimes(2);
    });

    it('refuses a drop that breaks the status rules', async () => {
        const element = await create();
        drag(card(element, 'a1'), 'dragstart');
        await flush();
        expect(column(element, 'Negotiating').className).toContain('stage-blocked');
        expect(drag(column(element, 'Negotiating'), 'dragover').defaultPrevented).toBe(false);
        drag(column(element, 'Negotiating'), 'drop');
        await flush();
        expect(updateRecord).not.toHaveBeenCalled();
    });

    it('moves a card from its menu and reports server errors', async () => {
        updateRecord.mockRejectedValue({ body: { message: 'Invalid status change.' } });
        const toast = jest.fn();
        const element = await create();
        element.addEventListener('lightning__showtoast', toast);
        const menu = card(element, 'a1').querySelector('lightning-button-menu');
        menu.dispatchEvent(new CustomEvent('select', { detail: { value: 'Interviewing' } }));
        await flush();
        expect(updateRecord).toHaveBeenCalledWith({ fields: { Id: 'a1', Status__c: 'Interviewing' } });
        expect(toast.mock.calls[0][0].detail).toMatchObject({ variant: 'error', message: 'Invalid status change.' });
        expect(card(element, 'a1').className).toBe('job');
    });

    it('charts six months, including empty ones, and ignores older data', async () => {
        const element = await create();
        expect(element.shadowRoot.querySelector('.months')).toBeNull();
        getApplicationTrends.emit([{ month: '2001-01', count: 9 }]);
        await flush();
        const counts = [...element.shadowRoot.querySelectorAll('.month-count')].map((item) => item.textContent);
        expect(counts).toEqual(['0', '0', '0', '0', '0', '0']);
    });

    it('filters the board by search', async () => {
        const element = await create();
        element.shadowRoot
            .querySelector('lightning-input')
            .dispatchEvent(new CustomEvent('change', { detail: { value: 'glob' } }));
        await flush();
        expect(card(element, 'a1')).toBeNull();
        expect(card(element, 'a2')).not.toBeNull();
    });

    it('shows the empty state and the error state', async () => {
        const element = await create({ ...DATA, totalApplications: 0 });
        expect(element.shadowRoot.querySelector('.empty')).not.toBeNull();
        getApplicationAnalytics.error({ message: 'No access' });
        await flush();
        expect(element.shadowRoot.querySelector('c-error-panel').friendlyMessage).toBe('No access');
    });
});
