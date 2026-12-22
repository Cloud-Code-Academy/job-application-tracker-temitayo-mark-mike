import { createElement } from 'lwc';
import ApplicationAnalyticsDashboard from 'c/applicationAnalyticsDashboard';
import { updateRecord } from 'lightning/uiRecordApi';
import getApplicationAnalytics from '@salesforce/apex/ApplicationAnalyticsService.getApplicationAnalytics';
import getApplicationTrends from '@salesforce/apex/ApplicationAnalyticsService.getApplicationTrends';
import { STATUS_ORDER, toDayValue } from 'c/trackerUtils';

jest.mock('@salesforce/apex/ApplicationAnalyticsService.getApplicationAnalytics', () => {
    const { createApexTestWireAdapter } = require('@salesforce/sfdx-lwc-jest');
    return { default: createApexTestWireAdapter(jest.fn()) };
}, { virtual: true });
jest.mock('@salesforce/apex/ApplicationAnalyticsService.getApplicationTrends', () => {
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

const APPLICATIONS = {
    Saved: [{ id: 'a01', company: '=HYPERLINK("x")', position: 'Admin "Lead"' }],
    Applied: [{ id: 'a02', company: 'Acme', position: 'Developer', applicationDate: '2026-12-13', salary: 100000 }],
    Interviewing: [{ id: 'a03', company: 'Globex', position: 'Architect' }]
};
const ANALYTICS = {
    totalApplications: 3,
    activeApplications: 3,
    submittedApplications: 2,
    statusBreakdown: [{ label: 'Saved', count: 1 }],
    pipeline: STATUS_ORDER.map((name) => ({
        name,
        count: (APPLICATIONS[name] || []).length,
        applications: APPLICATIONS[name] || []
    }))
};

describe('c-application-analytics-dashboard', () => {

    afterEach(() => {
        while (document.body.firstChild) {
            document.body.removeChild(document.body.firstChild);
        }
        jest.clearAllMocks();
    });

    async function render() {
        const element = createElement('c-application-analytics-dashboard', { is: ApplicationAnalyticsDashboard });
        document.body.appendChild(element);
        getApplicationAnalytics.emit(ANALYTICS);
        getApplicationTrends.emit([{ month: toDayValue(new Date()).slice(0, 7), count: 3 }]);
        await flush();
        return element;
    }

    function choose(element, id, status) {
        const select = query(element, `select[data-id="${id}"]`);
        select.value = status;
        select.dispatchEvent(new CustomEvent('change'));
    }

    it('shows a column for every status, with dates on the right day', async () => {
        const element = await render();
        expect(queryAll(element, '.stage').map((stage) => stage.dataset.stage)).toEqual(STATUS_ORDER);
        expect(query(element, '.job[data-id="a02"]').textContent).toContain('Dec 13');
    });

    it('moves an application from its menu', async () => {
        const element = await render();
        choose(element, 'a02', 'Interviewing');
        await flush();
        expect(updateRecord).toHaveBeenCalledWith({ fields: { Id: 'a02', Status__c: 'Interviewing' } });
    });

    it('moves an application by drag and drop, but only where the rules allow', async () => {
        const element = await render();
        const card = query(element, '.job[data-id="a02"]');

        card.dispatchEvent(new CustomEvent('dragstart'));
        await flush();
        expect(query(element, '[data-stage="Negotiating"]').className).toContain('stage-blocked');
        expect(query(element, '[data-stage="Interviewing"]').className).toContain('stage-open');

        query(element, '[data-stage="Negotiating"]').dispatchEvent(new CustomEvent('drop'));
        await flush();
        expect(updateRecord).not.toHaveBeenCalled();

        card.dispatchEvent(new CustomEvent('dragstart'));
        query(element, '[data-stage="Interviewing"]').dispatchEvent(new CustomEvent('drop'));
        await flush();
        expect(updateRecord).toHaveBeenCalledWith({ fields: { Id: 'a02', Status__c: 'Interviewing' } });
    });

    it('shows the reason when a move is rejected', async () => {
        const element = await render();
        const onToast = jest.fn();
        element.addEventListener('lightning__showtoast', onToast);
        updateRecord.mockRejectedValueOnce({
            body: { output: { fieldErrors: { Salary__c: [{ message: 'Salary is too high.' }] } } }
        });
        choose(element, 'a02', 'Closed');
        await flush();
        expect(onToast.mock.calls[0][0].detail.message).toBe('Salary is too high.');
    });

    it('filters the board by company or position', async () => {
        const element = await render();
        query(element, 'lightning-input').dispatchEvent(new CustomEvent('change', { detail: { value: 'architect' } }));
        await flush();
        expect(queryAll(element, '.job').map((job) => job.dataset.id)).toEqual(['a03']);
    });

    it('shows the last six months, including empty ones', async () => {
        const element = await render();
        expect(queryAll(element, '.month-value').map((value) => value.textContent)).toEqual(['0', '0', '0', '0', '0', '3']);
    });

    it('exports every application with safe, quoted values', async () => {
        const element = await render();
        const BlobMock = jest.spyOn(global, 'Blob').mockImplementation(function MockBlob(parts) {
            this.csv = parts[0];
        });
        URL.createObjectURL = jest.fn(() => 'blob:csv');
        URL.revokeObjectURL = jest.fn();
        jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

        queryAll(element, 'lightning-button')
            .find((button) => button.label === 'Export CSV')
            .click();
        const { csv } = BlobMock.mock.instances[0];
        BlobMock.mockRestore();

        expect(csv.split('\r\n')).toHaveLength(4);
        expect(csv).toContain(`"'=HYPERLINK(""x"")","Admin ""Lead""","Saved","",""`);
    });
});
