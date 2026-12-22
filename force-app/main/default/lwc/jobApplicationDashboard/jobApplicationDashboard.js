import { LightningElement, api, wire } from 'lwc';
import { NavigationMixin } from 'lightning/navigation';
import { refreshApex } from '@salesforce/apex';
import getJobApplicationStats from '@salesforce/apex/ApplicationAnalyticsService.getJobApplicationStats';
import getRecentApplications from '@salesforce/apex/ApplicationAnalyticsService.getRecentApplications';
import { errorMessage, formatCurrency, formatDay, formatPercent, statusClass } from 'c/trackerUtils';

export default class JobApplicationDashboard extends NavigationMixin(LightningElement) {
    @api recordId;

    timeframe = '30';
    recentLimit = 5;
    isLoading = true;
    wiredStats = {};
    wiredRecent = {};

    timeframeOptions = [
        { label: 'Last 7 days', value: '7' },
        { label: 'Last 30 days', value: '30' },
        { label: 'Last 90 days', value: '90' },
        { label: 'All time', value: 'all' }
    ];

    @wire(getJobApplicationStats, { timeframeDays: '$timeframe' })
    handleStats(result) {
        this.wiredStats = result;
        if (result.data || result.error) {
            this.isLoading = false;
        }
    }

    @wire(getRecentApplications, { limitCount: '$recentLimit' })
    handleRecent(result) {
        this.wiredRecent = result;
    }

    get loadError() {
        return this.wiredStats.error ? errorMessage(this.wiredStats.error) : null;
    }

    get recentError() {
        return this.wiredRecent.error ? errorMessage(this.wiredRecent.error) : null;
    }

    get hasData() {
        return !this.isLoading && this.wiredStats.data?.totalApplications > 0;
    }

    get emptyMessage() {
        return this.timeframe === 'all'
            ? 'No applications yet. Create one and your progress will appear here.'
            : `No applications added in the last ${this.timeframe} days. Try a longer timeframe.`;
    }

    get stats() {
        const data = this.wiredStats.data;
        const hasSalary = data.maxSalary > 0;
        return [
            { label: 'Applications', value: data.totalApplications, note: `${data.submittedApplications} submitted` },
            { label: 'Active', value: data.activeApplications, note: 'not closed' },
            { label: 'Interview rate', value: formatPercent(data.interviewRate), note: 'of submitted' },
            {
                label: 'Average salary',
                value: hasSalary ? formatCurrency(data.averageSalary) : 'None yet',
                note: hasSalary ? `${formatCurrency(data.minSalary)} to ${formatCurrency(data.maxSalary)}` : ''
            }
        ];
    }

    get statusBars() {
        const breakdown = this.wiredStats.data.statusBreakdown || [];
        const largest = Math.max(1, ...breakdown.map((item) => item.count));
        return breakdown.map((item) => ({ ...item, style: `width: ${(item.count / largest) * 100}%` }));
    }

    get recentApplications() {
        return (this.wiredRecent.data || []).map((record) => ({
            id: record.Id,
            company: record.Company_Name__c,
            status: record.Status__c,
            badgeClass: statusClass(record.Status__c),
            detail: [record.Position_Title__c, formatDay(record.Application_Date__c)].filter(Boolean).join(' • ')
        }));
    }

    handleTimeframeChange(event) {
        if (event.detail.value !== this.timeframe) {
            this.isLoading = true;
            this.timeframe = event.detail.value;
        }
    }

    async handleRefresh() {
        this.isLoading = true;
        try {
            await Promise.all([refreshApex(this.wiredStats), refreshApex(this.wiredRecent)]);
        } catch (error) {
            // The wire result carries the error, and the error panel shows it
        } finally {
            this.isLoading = false;
        }
    }

    handleOpen(event) {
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
