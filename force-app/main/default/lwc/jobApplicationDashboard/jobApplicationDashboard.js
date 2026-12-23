import { LightningElement, wire } from 'lwc';
import { NavigationMixin } from 'lightning/navigation';
import { refreshApex } from '@salesforce/apex';
import getJobApplicationStats from '@salesforce/apex/ApplicationAnalyticsService.getJobApplicationStats';
import getRecentApplications from '@salesforce/apex/ApplicationAnalyticsService.getRecentApplications';
import { STATUSES, badgeClass, errorMessage, formatCurrency, formatDate, formatPercent } from 'c/jobUtils';

export default class JobApplicationDashboard extends NavigationMixin(LightningElement) {
    stats;
    recent = [];
    error;
    timeframe = '30';
    showDetails = false;
    isRefreshing = false;
    wiredStatsResult;
    wiredRecentResult;

    timeframeOptions = [
        { label: 'Last 7 days', value: '7' },
        { label: 'Last 30 days', value: '30' },
        { label: 'Last 90 days', value: '90' },
        { label: 'All time', value: 'all' }
    ];

    @wire(getJobApplicationStats, { timeframeDays: '$timeframe' })
    wiredStats(result) {
        this.wiredStatsResult = result;
        if (result.data) {
            this.stats = result.data;
            this.error = undefined;
        } else if (result.error) {
            this.error = errorMessage(result.error, 'Your dashboard could not be loaded.');
        }
    }

    @wire(getRecentApplications, { limitCount: 5 })
    wiredRecent(result) {
        this.wiredRecentResult = result;
        if (result.data) this.recent = result.data;
    }

    get isLoading() {
        return !this.stats && !this.error;
    }

    get isReady() {
        return Boolean(this.stats) && !this.error;
    }

    get total() {
        return this.stats?.totalApplications || 0;
    }

    get hasData() {
        return this.total > 0;
    }

    get detailsLabel() {
        return this.showDetails ? 'Show less' : 'Show details';
    }

    get showBreakdown() {
        return this.hasData && this.showDetails;
    }

    get emptyMessage() {
        return this.timeframe === 'all'
            ? "You haven't added any applications yet."
            : `No applications added in the last ${this.timeframe} days. Try a longer timeframe.`;
    }

    get metrics() {
        const { activeApplications, submittedApplications, averageSalary, minSalary, maxSalary, interviewsScheduled } =
            this.stats;
        return [
            { label: 'Applications', value: this.total, note: `${activeApplications} active` },
            {
                label: 'Interview rate',
                value: formatPercent(submittedApplications ? (interviewsScheduled / submittedApplications) * 100 : 0),
                note: `${interviewsScheduled} of ${submittedApplications} submitted`
            },
            {
                label: 'Average salary',
                value: maxSalary ? formatCurrency(averageSalary) : '–',
                note: maxSalary ? `${formatCurrency(minSalary)} to ${formatCurrency(maxSalary)}` : 'No salaries added yet'
            }
        ];
    }

    get breakdown() {
        const counts = this.stats.statusBreakdown;
        const longest = Math.max(...Object.values(counts), 1);
        return STATUSES.filter((status) => counts[status]).map((status) => ({
            status,
            count: counts[status],
            percent: formatPercent((counts[status] / this.total) * 100),
            style: `width: ${(counts[status] / longest) * 100}%`
        }));
    }

    get topCompanies() {
        return this.stats.topCompanies;
    }

    get recentApplications() {
        return this.recent.map((app) => ({
            id: app.Id,
            company: app.Company_Name__c,
            detail: [
                app.Position_Title__c,
                app.Salary__c && formatCurrency(app.Salary__c),
                app.Application_Date__c && `Applied ${formatDate(app.Application_Date__c)}`
            ]
                .filter(Boolean)
                .join(' · '),
            status: app.Status__c,
            badge: badgeClass(app.Status__c)
        }));
    }

    get hasRecent() {
        return this.recent.length > 0;
    }

    handleTimeframeChange(event) {
        this.stats = undefined;
        this.error = undefined;
        this.timeframe = event.detail.value;
    }

    handleToggleDetails() {
        this.showDetails = !this.showDetails;
    }

    async handleRefresh() {
        this.isRefreshing = true;
        try {
            await Promise.all([refreshApex(this.wiredStatsResult), refreshApex(this.wiredRecentResult)]);
        } catch (error) {
            this.error = errorMessage(error, 'Your dashboard could not be refreshed.');
        } finally {
            this.isRefreshing = false;
        }
    }

    handleOpenRecord(event) {
        this[NavigationMixin.Navigate]({
            type: 'standard__recordPage',
            attributes: {
                recordId: event.currentTarget.dataset.id,
                objectApiName: 'Job_Application__c',
                actionName: 'view'
            }
        });
    }

    handleViewAll() {
        this[NavigationMixin.Navigate]({
            type: 'standard__objectPage',
            attributes: { objectApiName: 'Job_Application__c', actionName: 'list' }
        });
    }
}
