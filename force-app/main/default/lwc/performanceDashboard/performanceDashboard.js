import { LightningElement, api, wire } from 'lwc';
import { NavigationMixin } from 'lightning/navigation';
import { refreshApex } from '@salesforce/apex';
import getInterviewPerformance from '@salesforce/apex/FeedbackAnalyticsService.getInterviewPerformance';
import { downloadCsv, formatPercent, reduceError, relativeDay } from 'c/trackerUtils';

const oneDecimal = (value) => (value === null || value === undefined ? 'Not rated' : value.toFixed(1));

export default class PerformanceDashboard extends NavigationMixin(LightningElement) {
    @api recordId = null; // Limits the view to one application on a record page
    @api hideFilters = false;

    data;
    errorMessage;
    isLoading = true;
    dateRange = 'all';
    interviewType = '';
    wiredResult;

    dateRangeOptions = [
        { label: 'Last 30 days', value: '30' },
        { label: 'Last 90 days', value: '90' },
        { label: 'Last year', value: '365' },
        { label: 'All time', value: 'all' }
    ];
    interviewTypeOptions = [
        { label: 'All types', value: '' },
        ...[
            'Phone Screen',
            'Technical Interview',
            'Behavioral Interview',
            'Leadership Interview',
            'Panel Interview',
            'Final Interview',
            'Cultural Fit',
            'Case Study'
        ].map((label) => ({ label, value: label }))
    ];

    @wire(getInterviewPerformance, {
        dateRange: '$dateRange',
        interviewType: '$interviewType',
        jobApplicationId: '$recordId'
    })
    wiredPerformance(result) {
        this.wiredResult = result;
        if (result.data) {
            this.data = result.data;
            this.errorMessage = undefined;
            this.isLoading = false;
        } else if (result.error) {
            this.data = undefined;
            this.errorMessage = reduceError(result.error);
            this.isLoading = false;
        }
    }

    get showFilterBar() {
        return !this.hideFilters;
    }

    get hasData() {
        return this.data?.totalFeedback > 0;
    }

    get isExportDisabled() {
        return !this.hasData;
    }

    get stats() {
        const { totalFeedback, totalApplications, averageRating, successRate } = this.data;
        return [
            { label: 'Interviews reviewed', value: totalFeedback, note: 'Submitted feedback' },
            { label: 'Applications', value: totalApplications, note: 'With feedback' },
            { label: 'Average rating', value: oneDecimal(averageRating), note: 'Out of 5' },
            {
                label: 'Strong interviews',
                value: successRate === null ? 'Not rated' : formatPercent(successRate),
                note: 'Rated 4 or higher'
            }
        ];
    }

    get trendPoints() {
        const { trend } = this.data;
        const step = trend.length > 1 ? 100 / (trend.length - 1) : 0;
        return trend.map((point, index) => {
            const x = trend.length > 1 ? index * step : 50;
            const y = 100 - ((point.value - 1) / 4) * 100;
            return {
                key: `${index}-${point.label}`,
                x,
                y,
                title: `${point.label}: ${oneDecimal(point.value)} out of 5`,
                style: `left: ${x}%; top: ${y}%`
            };
        });
    }

    get trendLine() {
        return this.trendPoints.map(({ x, y }) => `${x},${y}`).join(' ');
    }

    get trendDescription() {
        return this.trendPoints.map((point) => point.title).join(', ');
    }

    get firstLabel() {
        return this.data.trend[0]?.label;
    }

    get lastLabel() {
        const { trend } = this.data;
        return trend.length > 1 ? trend[trend.length - 1].label : '';
    }

    get competencyBars() {
        return Object.entries(this.data.competencies).map(([label, value]) => ({
            label,
            value: oneDecimal(value),
            barStyle: `width: ${(value / 5) * 100}%; background-color: #2a78d6`
        }));
    }

    get recentFeedback() {
        return this.data.recentFeedback.map((item) => ({
            ...item,
            ratingLabel: item.rating ? `${oneDecimal(item.rating)} of 5` : 'Not rated',
            when: relativeDay(item.interviewDate)
        }));
    }

    handleFilterChange(event) {
        this.isLoading = true;
        this[event.target.name] = event.detail.value;
    }

    async handleRetry() {
        this.isLoading = true;
        try {
            await refreshApex(this.wiredResult);
        } finally {
            this.isLoading = false;
        }
    }

    handleOpenFeedback(event) {
        this[NavigationMixin.Navigate]({
            type: 'standard__recordPage',
            attributes: {
                recordId: event.currentTarget.dataset.id,
                objectApiName: 'Interview_Feedback__c',
                actionName: 'view'
            }
        });
    }

    handleExport() {
        downloadCsv(
            [
                ['Metric', 'Value'],
                ...this.stats.map(({ label, value }) => [label, value]),
                ...this.competencyBars.map(({ label, value }) => [`${label} rating`, value]),
                ['Interview date', 'Overall rating'],
                ...this.data.trend.map(({ label, value }) => [label, value])
            ],
            'interview-performance'
        );
    }
}
