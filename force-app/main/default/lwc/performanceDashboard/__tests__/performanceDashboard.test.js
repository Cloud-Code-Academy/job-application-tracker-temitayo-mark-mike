import { createElement } from 'lwc';
import PerformanceDashboard from 'c/performanceDashboard';
import getInterviewPerformance from '@salesforce/apex/FeedbackAnalyticsService.getInterviewPerformance';

jest.mock('@salesforce/apex/FeedbackAnalyticsService.getInterviewPerformance', () => {
    const { createApexTestWireAdapter } = require('@salesforce/sfdx-lwc-jest');
    return { default: createApexTestWireAdapter(jest.fn()) };
}, { virtual: true });

const DATA = {
    totalFeedback: 2,
    totalApplications: 1,
    averageRating: 3.96,
    successRate: 50,
    competencies: { Technical: 4 },
    trend: [
        { label: '01/05', value: 3 },
        { label: '01/12', value: 5 }
    ],
    recentFeedback: [],
    recommendations: []
};

describe('c-performance-dashboard', () => {
    let element;
    beforeEach(() => {
        element = createElement('c-performance-dashboard', { is: PerformanceDashboard });
        document.body.appendChild(element);
    });
    afterEach(() => {
        document.body.removeChild(element);
    });

    it('requests data for a standalone page', () => {
        expect(getInterviewPerformance.getLastConfig()).toEqual({
            dateRange: 'all',
            interviewType: '',
            jobApplicationId: null
        });
    });

    it('plots ratings on a 1 to 5 scale', async () => {
        getInterviewPerformance.emit(DATA);
        await Promise.resolve();
        expect(element.shadowRoot.querySelector('polyline').getAttribute('points')).toBe('0,50 100,0');
        const values = [...element.shadowRoot.querySelectorAll('.stat-value')].map((node) => node.textContent);
        expect(values).toEqual(['2', '1', '4.0', '50%']);
    });

    it('says when nothing has been rated instead of showing zero', async () => {
        getInterviewPerformance.emit({ ...DATA, averageRating: null, successRate: null, trend: [], competencies: {} });
        await Promise.resolve();
        const values = [...element.shadowRoot.querySelectorAll('.stat-value')].map((node) => node.textContent);
        expect(values.slice(2)).toEqual(['Not rated', 'Not rated']);
    });
});
