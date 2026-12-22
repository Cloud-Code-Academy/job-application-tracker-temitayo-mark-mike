import { createElement } from 'lwc';
import ApplicationAnalyticsDashboard from 'c/applicationAnalyticsDashboard';
import getApplicationAnalytics from '@salesforce/apex/ApplicationAnalyticsService.getApplicationAnalytics';
import getApplicationTrends from '@salesforce/apex/ApplicationAnalyticsService.getApplicationTrends';
import { updateRecord } from 'lightning/uiRecordApi';
import { refreshApex } from '@salesforce/apex';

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

const APP = (id, company, salary = 100000) => ({
    id, company, position: 'Developer', applicationDate: '2025-01-15', salary
});
const ANALYTICS = {
    totalApplications: 3,
    activeApplications: 3,
    interviewRate: 33.3333333,
    successRate: 0,
    averageSalary: 100000,
    highestSalary: 120000,
    minSalary: 80000,
    maxSalary: 120000,
    statusBreakdown: [{ label: 'Saved', count: 1 }, { label: 'Applied', count: 1 }, { label: 'Interviewing', count: 1 }],
    recentActivity: [
        { id: 'a1', title: 'Acme', subtitle: 'Developer', status: 'Saved', lastModified: new Date().toISOString() }
    ],
    pipeline: [
        { name: 'Saved', count: 1, applications: [APP('a1', 'Acme')] },
        { name: 'Applying', count: 0, applications: [] },
        { name: 'Applied', count: 1, applications: [APP('a2', 'Beta "Labs"')] },
        { name: 'Interviewing', count: 1, applications: [APP('a3', 'Gamma')] },
        { name: 'Negotiating', count: 0, applications: [] },
        { name: 'Accepted', count: 0, applications: [] },
        { name: 'Closed', count: 0, applications: [] }
    ]
};

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
const text = (element, selector) => element.shadowRoot.querySelector(selector)?.textContent;

afterEach(() => {
    while (document.body.firstChild) document.body.removeChild(document.body.firstChild);
    jest.clearAllMocks();
});


async function create(analytics = ANALYTICS) {
    const element = createElement('c-application-analytics-dashboard', { is: ApplicationAnalyticsDashboard });
    document.body.appendChild(element);
    getApplicationAnalytics.emit(analytics);
    getApplicationTrends.emit([{ month: '2025-01', count: 0 }, { month: '2025-02', count: 4 }]);
    await flush();
    return element;
}
const stage = (element, name) => element.shadowRoot.querySelector(`.pipeline-stage[data-status="${name}"]`);
const move = (element, id, value) => {
    const menu = element.shadowRoot.querySelector(`lightning-button-menu[data-id="${id}"]`);
    menu.dispatchEvent(new CustomEvent('select', { detail: { value } }));
};

describe('c-application-analytics-dashboard', () => {
    it('shows a spinner until data arrives', async () => {
        const element = createElement('c-application-analytics-dashboard', { is: ApplicationAnalyticsDashboard });
        document.body.appendChild(element);
        await flush();
        expect(element.shadowRoot.querySelector('lightning-spinner')).not.toBeNull();
        expect(element.shadowRoot.querySelector('.empty-state')).toBeNull();
    });

    it('shows every stage, including Saved and Applying', async () => {
        const element = await create();
        expect(element.shadowRoot.querySelectorAll('.pipeline-stage')).toHaveLength(7);
        expect(stage(element, 'Saved').textContent).toContain('Acme');
        expect(text(element, '.interview-rate .metric-value')).toBe('33.3%');
        expect(stage(element, 'Saved').textContent).toContain('Jan 15');
    });

    it('labels months in the trend chart correctly', async () => {
        const element = await create();
        const labels = [...element.shadowRoot.querySelectorAll('.trend-label')].map((el) => el.textContent);
        expect(labels).toEqual(['Jan', 'Feb']);
    });

    it('filters the board by search term', async () => {
        const element = await create();
        const search = element.shadowRoot.querySelector('.board-search');
        search.value = 'gam';
        search.dispatchEvent(new CustomEvent('change'));
        await flush();
        expect(element.shadowRoot.querySelectorAll('.pipeline-application')).toHaveLength(1);
    });

    it('moves a card and saves the new status', async () => {
        updateRecord.mockResolvedValue({});
        const element = await create();
        move(element, 'a2', 'Interviewing');
        await Promise.resolve();
        expect(stage(element, 'Interviewing').textContent).toContain('Beta');
        await flush();
        expect(updateRecord).toHaveBeenCalledWith({ fields: { Id: 'a2', Status__c: 'Interviewing' } });
        expect(refreshApex).toHaveBeenCalled();
    });

    it('puts the card back when the save fails', async () => {
        updateRecord.mockRejectedValue({ body: { message: 'Blocked by validation rule' } });
        const element = await create();
        const toast = jest.fn();
        element.addEventListener('lightning__showtoast', toast);
        move(element, 'a2', 'Interviewing');
        await flush();
        expect(stage(element, 'Applied').textContent).toContain('Beta');
        expect(toast.mock.calls[0][0].detail.message).toBe('Blocked by validation rule');
    });

    it('accepts a drop only on an allowed stage', async () => {
        updateRecord.mockResolvedValue({});
        const element = await create();
        const drag = (type, target) => {
            const event = new CustomEvent(type, { bubbles: true, cancelable: true });
            event.dataTransfer = { setData: jest.fn() };
            target.dispatchEvent(event);
            return event;
        };
        drag('dragstart', element.shadowRoot.querySelector('.pipeline-application[data-id="a2"]'));
        await flush();
        expect(drag('dragover', stage(element, 'Negotiating')).defaultPrevented).toBe(false);
        expect(drag('dragover', stage(element, 'Interviewing')).defaultPrevented).toBe(true);
        drag('drop', stage(element, 'Interviewing'));
        await flush();
        expect(updateRecord).toHaveBeenCalledTimes(1);
    });

    it('exports every application as CSV', async () => {
        const element = await create();
        let blob;
        window.URL.createObjectURL = jest.fn((value) => { blob = value; return 'blob:x'; });
        window.URL.revokeObjectURL = jest.fn();
        jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
        element.shadowRoot.querySelectorAll('lightning-button').forEach((button) => {
            if (button.label === 'Export CSV') button.click();
        });
        const csv = await new Promise((resolve) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result);
            reader.readAsText(blob);
        });
        expect(csv.split('\n')).toHaveLength(4);
        expect(csv).toContain('"Acme","Developer","Saved","2025-01-15","100000"');
        expect(csv).toContain('Beta ""Labs""');
    });

    it('shows an error with retry, not the empty state', async () => {
        const element = createElement('c-application-analytics-dashboard', { is: ApplicationAnalyticsDashboard });
        document.body.appendChild(element);
        getApplicationAnalytics.error({ message: 'Boom' });
        await flush();
        expect(element.shadowRoot.querySelector('c-error-panel').friendlyMessage).toBe('Boom');
        expect(element.shadowRoot.querySelector('.empty-state')).toBeNull();
    });
});
