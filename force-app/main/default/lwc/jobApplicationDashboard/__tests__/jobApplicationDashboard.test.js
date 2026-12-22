import { createElement } from 'lwc';
import JobApplicationDashboard from 'c/jobApplicationDashboard';
import getJobApplicationStats from '@salesforce/apex/ApplicationAnalyticsService.getJobApplicationStats';

jest.mock('@salesforce/apex/ApplicationAnalyticsService.getJobApplicationStats', () => {
    const { createApexTestWireAdapter } = require('@salesforce/sfdx-lwc-jest');
    return { default: createApexTestWireAdapter(jest.fn()) };
}, { virtual: true });

const STATS = {
    totalApplications: 5,
    submittedApplications: 4,
    responsesReceived: 2,
    interviewsScheduled: 1,
    averageSalary: 100000,
    minSalary: 90000,
    maxSalary: 110000,
    statusBreakdown: [{ label: 'Applied', count: 5 }],
    topCompanies: [{ name: 'Acme', count: 2 }]
};

describe('c-job-application-dashboard', () => {
    let element;
    beforeEach(() => {
        element = createElement('c-job-application-dashboard', { is: JobApplicationDashboard });
        document.body.appendChild(element);
    });
    afterEach(() => {
        document.body.removeChild(element);
    });

    it('measures rates against submitted applications', async () => {
        getJobApplicationStats.emit(STATS);
        await Promise.resolve();
        const values = [...element.shadowRoot.querySelectorAll('.stat-value')].map((node) => node.textContent);
        expect(values).toEqual(['5', '50%', '25%', '$100,000']);
    });

    it('requests the selected timeframe', async () => {
        element.shadowRoot
            .querySelector('lightning-combobox')
            .dispatchEvent(new CustomEvent('change', { detail: { value: 'all' } }));
        await Promise.resolve();
        expect(getJobApplicationStats.getLastConfig()).toEqual({ timeframeDays: 'all' });
    });

    it('shows an empty state and an error state', async () => {
        getJobApplicationStats.emit({ totalApplications: 0 });
        await Promise.resolve();
        expect(element.shadowRoot.querySelector('.empty-title').textContent).toBe('No applications in this period');
        getJobApplicationStats.error({ message: 'Nope' });
        await Promise.resolve();
        expect(element.shadowRoot.querySelector('c-error-panel').errorDetails).toBe('Nope');
    });
});
