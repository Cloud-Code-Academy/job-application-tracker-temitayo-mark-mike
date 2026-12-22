import { LightningElement, wire } from 'lwc';
import { ShowToastEvent } from 'lightning/platformShowToastEvent';
import { refreshApex } from '@salesforce/apex';
import getExecutiveKPIs from '@salesforce/apex/ExecutiveReportingService.getExecutiveKPIs';
import getMonthlyPerformanceReport from '@salesforce/apex/ExecutiveReportingService.getMonthlyPerformanceReport';
import getQuarterlyBusinessReview from '@salesforce/apex/ExecutiveReportingService.getQuarterlyBusinessReview';
import { STATUS_COLORS, downloadCsv, formatPercent, reduceError } from 'c/trackerUtils';

const NEUTRAL_BAR = '#2a78d6';
const days = (value) => (value === null || value === undefined ? 'No data' : `${value} days`);

export default class ExecutiveKpiDashboard extends LightningElement {
    isLoading = true;
    errorMessage;
    kpis;
    wiredResult;

    @wire(getExecutiveKPIs)
    wiredKpis(result) {
        this.wiredResult = result;
        if (result.data) {
            this.kpis = result.data;
            this.errorMessage = undefined;
            this.isLoading = false;
        } else if (result.error) {
            this.kpis = undefined;
            this.errorMessage = reduceError(result.error);
            this.isLoading = false;
        }
    }

    get hasData() {
        return this.kpis?.marketDiversification > 0;
    }

    get isEmpty() {
        return Boolean(this.kpis) && !this.hasData;
    }

    get stats() {
        const { kpis } = this;
        const change = kpis.weekOverWeekGrowth;
        return [
            {
                label: 'This week',
                value: kpis.thisWeekApplications,
                note: `${change > 0 ? '+' : ''}${formatPercent(change)} on last week`
            },
            { label: 'This month', value: kpis.thisMonthApplications, note: 'Applications' },
            {
                label: 'Interview rate',
                value: formatPercent(kpis.applicationToInterview),
                note: 'Of all applications'
            },
            {
                label: 'Success rate',
                value: formatPercent(kpis.overallSuccessRate),
                note: `${kpis.acceptedCount} accepted`
            }
        ];
    }

    get panels() {
        const { kpis } = this;
        const reachedOffer = kpis.negotiatingCount + kpis.acceptedCount;
        const reachedInterview = kpis.interviewingCount + reachedOffer;
        return [
            {
                title: 'How far applications got',
                note: 'Based on current status',
                bars: this.toBars([
                    { name: 'Interview', count: reachedInterview, color: STATUS_COLORS.Interviewing },
                    { name: 'Negotiation', count: reachedOffer, color: STATUS_COLORS.Negotiating },
                    { name: 'Accepted', count: kpis.acceptedCount, color: STATUS_COLORS.Accepted }
                ])
            },
            {
                title: 'Average time from applying',
                note: 'From status history',
                bars: this.toBars(
                    [
                        { name: 'First reply', count: kpis.averageResponseTime },
                        { name: 'Interview', count: kpis.averageInterviewTime },
                        { name: 'Offer', count: kpis.averageOfferTime }
                    ],
                    days
                )
            },
            { title: 'Companies', note: 'Most applications', bars: this.toBars(kpis.topCompanies) },
            { title: 'Positions', note: 'Most applications', bars: this.toBars(kpis.topPositions) }
        ];
    }

    toBars(items = [], format = (value) => value) {
        const largest = Math.max(1, ...items.map((item) => item.count || 0));
        return items.map(({ name, count, color = NEUTRAL_BAR }) => ({
            label: name,
            value: format(count),
            barStyle: `width: ${((count || 0) / largest) * 100}%; min-width: 0; background-color: ${color}`
        }));
    }

    async handleRefresh() {
        this.isLoading = true;
        try {
            await refreshApex(this.wiredResult);
        } finally {
            this.isLoading = false;
        }
    }

    async handleDownloadReport(event) {
        this.isLoading = true;
        try {
            if (event.detail.value === 'quarter') {
                const report = await getQuarterlyBusinessReview({ year: null, quarter: null });
                downloadCsv(
                    [
                        ['Quarter', report.quarter],
                        ['Applications', report.totalApplications],
                        ['Interview rate %', report.successMetrics.interviewRate],
                        ['Success rate %', report.successMetrics.successRate],
                        ['Median salary', report.salaryTrends.median],
                        ['Month', 'Applications'],
                        ...report.monthlyTrends.map(({ month, count }) => [month, count])
                    ],
                    'quarterly-report'
                );
            } else {
                const report = await getMonthlyPerformanceReport({ year: null, month: null });
                downloadCsv(
                    [
                        ['Month', report.period],
                        ['Applications', report.totalApplications],
                        ['Previous month', report.monthOverMonth.previous],
                        ['Change %', report.monthOverMonth.growth],
                        ['Status', 'Applications'],
                        ...Object.entries(report.statusDistribution),
                        ['Date', 'Applications'],
                        ...report.dailyBreakdown.map(({ date, count }) => [date, count])
                    ],
                    'monthly-report'
                );
            }
        } catch (error) {
            this.dispatchEvent(
                new ShowToastEvent({ title: 'Report not created', message: reduceError(error), variant: 'error' })
            );
        } finally {
            this.isLoading = false;
        }
    }
}
