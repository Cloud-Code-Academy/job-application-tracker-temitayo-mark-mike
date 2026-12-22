import { createElement } from 'lwc';
import ApplicationAnalyticsDashboard from 'c/applicationAnalyticsDashboard';
import { mockNavigate } from 'lightning/navigation';
import getApplicationAnalytics from '@salesforce/apex/ApplicationAnalyticsService.getApplicationAnalytics';

jest.mock(
    '@salesforce/apex/ApplicationAnalyticsService.getApplicationAnalytics',
    () => {
        const { createApexTestWireAdapter } = require('@salesforce/sfdx-lwc-jest');
        return { default: createApexTestWireAdapter(jest.fn()) };
    },
    { virtual: true }
);

const STATUSES = ['Saved', 'Applying', 'Applied', 'Interviewing', 'Negotiating', 'Accepted', 'Closed'];
const app = (id, company) => ({ id, company, position: 'Developer', applicationDate: '2026-01-15', salary: 100000 });
const DATA = {
    totalApplications: 4,
    activeApplications: 4,
    statusBreakdown: [{ label: 'Interviewing', count: 1 }, { label: 'Saved', count: 3 }],
    recentActivity: [{ id: 'a1', title: 'Acme', subtitle: 'Developer', status: 'Saved', lastModified: new Date().toISOString() }],
    pipeline: STATUSES.map((name) => {
        const applications = name === 'Saved' ? [app('a1', 'Acme "West"'), app('a2', '=HYPERLINK("x")')] : [];
        return { name, count: applications.length, applications };
    })
};

jest.mock(
    'lightning/navigation',
    () => {
        const Navigate = Symbol('Navigate');
        const navigate = jest.fn();
        const NavigationMixin = (Base) => class extends Base {
            [Navigate](pageReference) {
                navigate(pageReference);
            }
        };
        NavigationMixin.Navigate = Navigate;
        return { NavigationMixin, mockNavigate: navigate };
    },
    { virtual: true }
);

const flushPromises = () => new Promise((resolve) => { process.nextTick(resolve); });

describe('c-application-analytics-dashboard', () => {
    let element;

    beforeEach(() => {
        element = createElement('c-application-analytics-dashboard', { is: ApplicationAnalyticsDashboard });
        document.body.appendChild(element);
    });

    afterEach(() => {
        document.body.removeChild(element);
        jest.restoreAllMocks();
        mockNavigate.mockClear();
    });

    const queryAll = (selector) => [...element.shadowRoot.querySelectorAll(selector)];
    const text = (selector) => queryAll(selector).map((node) => node.textContent);

    it('shows a stage for every status, including Saved and Applying', async () => {
        getApplicationAnalytics.emit(DATA);
        await flushPromises();
        expect(text('.stage-name')).toEqual(STATUSES);
        expect(queryAll('.stage-empty')).toHaveLength(6);
    });

    it('orders the status chart by stage', async () => {
        getApplicationAnalytics.emit(DATA);
        await flushPromises();
        expect(text('.status-label').map((label) => label.trim())).toEqual(['Saved', 'Interviewing']);
        expect(queryAll('.status-fill')[0].style.width).toBe('75%');
    });

    it('shows the application date that was entered, in any time zone', async () => {
        getApplicationAnalytics.emit(DATA);
        await flushPromises();
        expect(text('.app-date')[0]).toBe('Jan 15');
    });

    it('opens an application from a keyboard-focusable card', async () => {
        getApplicationAnalytics.emit(DATA);
        await flushPromises();
        const card = queryAll('.pipeline-application')[0];
        expect(card.tagName).toBe('BUTTON');
        card.click();
        expect(mockNavigate.mock.calls[0][0].attributes.recordId).toBe('a1');
    });

    it('exports CSV with quotes escaped and formulas disabled', async () => {
        let csv;
        jest.spyOn(global, 'Blob').mockImplementation(([content]) => { csv = content; });
        window.URL.createObjectURL = jest.fn(() => 'blob:test');
        window.URL.revokeObjectURL = jest.fn();
        jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

        getApplicationAnalytics.emit(DATA);
        await flushPromises();
        queryAll('lightning-button').find((button) => button.label === 'Export Data').click();

        expect(csv.split('\n')).toEqual([
            '"Company","Position","Status","Application Date","Salary"',
            '"Acme ""West""","Developer","Saved","2026-01-15","100000"',
            `"'=HYPERLINK(""x"")","Developer","Saved","2026-01-15","100000"`
        ]);
    });

    it('shows one state at a time: loading, then empty', async () => {
        expect(queryAll('lightning-spinner')).toHaveLength(1);
        expect(queryAll('.empty-state')).toHaveLength(0);

        getApplicationAnalytics.emit({ totalApplications: 0 });
        await flushPromises();
        expect(queryAll('lightning-spinner')).toHaveLength(0);
        expect(queryAll('.empty-state')).toHaveLength(1);
        expect(queryAll('.metric-card')).toHaveLength(0);
    });

    it('shows an error', async () => {
        jest.spyOn(console, 'error').mockImplementation(() => {});
        getApplicationAnalytics.error();
        await flushPromises();
        expect(text('.slds-alert_error')[0]).toContain('Failed to load analytics data');
        expect(queryAll('.empty-state')).toHaveLength(0);
    });
});
