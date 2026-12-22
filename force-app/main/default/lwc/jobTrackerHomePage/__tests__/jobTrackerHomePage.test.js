import { createElement } from 'lwc';
import JobTrackerHomePage from 'c/jobTrackerHomePage';
import getApplicationAnalytics from '@salesforce/apex/ApplicationAnalyticsService.getApplicationAnalytics';
import getActionItems from '@salesforce/apex/ApplicationAnalyticsService.getActionItems';
import { refreshApex } from '@salesforce/apex';
import { navigateMock } from 'lightning/navigation';

jest.mock(
    '@salesforce/apex/ApplicationAnalyticsService.getApplicationAnalytics',
    () => {
        const { createApexTestWireAdapter } = require('@salesforce/sfdx-lwc-jest');
        return { default: createApexTestWireAdapter(jest.fn()) };
    },
    { virtual: true }
);
jest.mock(
    '@salesforce/apex/ApplicationAnalyticsService.getActionItems',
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

function create() {
    const element = createElement('c-job-tracker-home-page', { is: JobTrackerHomePage });
    document.body.appendChild(element);
    return element;
}

describe('c-job-tracker-home-page', () => {
    beforeEach(() => {
        window.matchMedia = () => ({ matches: true });
    });

    it('rounds rates and sizes the status dot separately from its bar', async () => {
        const element = create();
        getApplicationAnalytics.emit(ANALYTICS);
        await flush();
        expect(text(element, '.stat-interview .stat-value')).toBe('33.3%');
        expect(element.shadowRoot.querySelector('.pipeline-dot').getAttribute('style')).not.toContain('width');
    });

    it('lists what needs attention and opens the record', async () => {
        const element = create();
        getApplicationAnalytics.emit(ANALYTICS);
        getActionItems.emit([
            { id: 'a1', type: 'followUp', title: 'Acme', subtitle: 'Dev', dueDate: '2020-01-01', isOverdue: true }
        ]);
        await flush();
        const item = element.shadowRoot.querySelector('.action-overdue');
        expect(item.textContent).toContain('Overdue by');
        item.click();
        expect(navigateMock.mock.calls[0][0].attributes.recordId).toBe('a1');
    });

    it('stops loading after a retry', async () => {
        const element = create();
        getApplicationAnalytics.error({ message: 'Boom' });
        await flush();
        element.shadowRoot.querySelector('c-error-panel').dispatchEvent(new CustomEvent('retry'));
        await flush();
        expect(refreshApex).toHaveBeenCalledTimes(2);
        expect(element.shadowRoot.querySelector('lightning-spinner')).toBeNull();
    });
});
