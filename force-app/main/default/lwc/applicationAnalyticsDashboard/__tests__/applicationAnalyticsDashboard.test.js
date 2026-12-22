import { createElement } from 'lwc';
import ApplicationAnalyticsDashboard from 'c/applicationAnalyticsDashboard';
import { updateRecord } from 'lightning/uiRecordApi';
import { refreshApex } from '@salesforce/apex';
import getApplicationAnalytics from '@salesforce/apex/ApplicationAnalyticsService.getApplicationAnalytics';

jest.mock('@salesforce/apex/ApplicationAnalyticsService.getApplicationAnalytics', () => {
    const { createApexTestWireAdapter } = require('@salesforce/sfdx-lwc-jest');
    return { default: createApexTestWireAdapter(jest.fn()) };
}, { virtual: true });
jest.mock('@salesforce/apex/ApplicationAnalyticsService.getApplicationTrends', () => {
    const { createApexTestWireAdapter } = require('@salesforce/sfdx-lwc-jest');
    return { default: createApexTestWireAdapter(jest.fn()) };
}, { virtual: true });
jest.mock('@salesforce/apex', () => ({ refreshApex: jest.fn(() => Promise.resolve()) }), { virtual: true });

const app = (id, company) => ({ id, company, position: 'Developer', applicationDate: '2026-01-05', salary: 100000 });
const ANALYTICS = {
    totalApplications: 2,
    activeApplications: 2,
    statusBreakdown: [{ label: 'Applied', count: 2 }],
    pipeline: [
        { name: 'Applied', count: 2, applications: [app('a01', 'Acme'), app('a02', 'Globex')] },
        { name: 'Interviewing', count: 0, applications: [] }
    ]
};
const flush = async () => {
    for (let i = 0; i < 5; i++) {
        // eslint-disable-next-line no-await-in-loop
        await Promise.resolve();
    }
};

describe('c-application-analytics-dashboard', () => {
    let element;
    const toast = jest.fn();
    const lane = (status) => element.shadowRoot.querySelector(`.lane[data-status="${status}"]`);
    const drag = async (id, status) => {
        element.shadowRoot.querySelector(`.app-card[data-id="${id}"]`).dispatchEvent(new CustomEvent('dragstart'));
        lane(status).dispatchEvent(new CustomEvent('dragover', { cancelable: true }));
        lane(status).dispatchEvent(new CustomEvent('drop', { cancelable: true }));
        await flush();
    };

    beforeEach(async () => {
        element = createElement('c-application-analytics-dashboard', { is: ApplicationAnalyticsDashboard });
        element.addEventListener('lightning__showtoast', (event) => toast(event.detail));
        document.body.appendChild(element);
        getApplicationAnalytics.emit(ANALYTICS);
        await flush();
    });
    afterEach(() => {
        document.body.removeChild(element);
        jest.clearAllMocks();
    });

    it('saves the new status when a card is dropped on another lane', async () => {
        updateRecord.mockResolvedValue({});
        await drag('a01', 'Interviewing');
        expect(updateRecord).toHaveBeenCalledWith({ fields: { Id: 'a01', Status__c: 'Interviewing' } });
        expect(refreshApex).toHaveBeenCalled();
    });

    it('does nothing when a card is dropped where it started', async () => {
        await drag('a01', 'Applied');
        expect(updateRecord).not.toHaveBeenCalled();
    });

    it('can change status from the card menu', async () => {
        updateRecord.mockResolvedValue({});
        element.shadowRoot
            .querySelector('lightning-button-menu[data-id="a02"]')
            .dispatchEvent(new CustomEvent('select', { detail: { value: 'Closed' } }));
        await flush();
        expect(updateRecord).toHaveBeenCalledWith({ fields: { Id: 'a02', Status__c: 'Closed' } });
    });

    it('stops loading when a validation rule rejects the move', async () => {
        updateRecord.mockRejectedValue({ body: { output: { errors: [{ message: 'Invalid status change.' }] } } });
        await drag('a01', 'Interviewing');
        expect(refreshApex).not.toHaveBeenCalled();
        expect(element.shadowRoot.querySelector('lightning-spinner')).toBeNull();
    });

    it('filters cards by company', async () => {
        element.shadowRoot
            .querySelector('lightning-input')
            .dispatchEvent(new CustomEvent('change', { detail: { value: 'glob' } }));
        await flush();
        const cards = [...element.shadowRoot.querySelectorAll('.app-company')];
        expect(cards.map((card) => card.textContent)).toEqual(['Globex']);
    });
});
