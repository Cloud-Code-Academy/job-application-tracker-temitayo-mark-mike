import { LightningElement, wire } from 'lwc';
import { NavigationMixin } from 'lightning/navigation';
import { ShowToastEvent } from 'lightning/platformShowToastEvent';
import { updateRecord } from 'lightning/uiRecordApi';
import { refreshApex } from '@salesforce/apex';
import getApplicationAnalytics from '@salesforce/apex/ApplicationAnalyticsService.getApplicationAnalytics';
import getApplicationTrends from '@salesforce/apex/ApplicationAnalyticsService.getApplicationTrends';
import {
    STATUSES,
    downloadCsv,
    formatCurrency,
    formatDate,
    formatPercent,
    reduceError,
    statusDotStyle,
    toStatusBars
} from 'c/trackerUtils';

const TREND_MONTHS = 6;

export default class ApplicationAnalyticsDashboard extends NavigationMixin(LightningElement) {
    isLoading = true;
    errorMessage;
    analytics;
    trends = [];
    trendMonths = TREND_MONTHS;
    searchTerm = '';
    draggedId;
    draggedFrom;
    dropStatus;
    wiredAnalyticsResult;
    wiredTrendsResult;

    @wire(getApplicationAnalytics)
    wiredAnalytics(result) {
        this.wiredAnalyticsResult = result;
        if (result.data) {
            this.analytics = result.data;
            this.errorMessage = undefined;
            this.isLoading = false;
        } else if (result.error) {
            this.analytics = undefined;
            this.errorMessage = reduceError(result.error);
            this.isLoading = false;
        }
    }

    @wire(getApplicationTrends, { timeframe: '$trendMonths' })
    wiredTrends(result) {
        this.wiredTrendsResult = result;
        this.trends = result.data || [];
    }

    get hasData() {
        return this.analytics?.totalApplications > 0;
    }

    get showEmptyState() {
        return !this.isLoading && this.analytics?.totalApplications === 0;
    }

    get isExportDisabled() {
        return !this.hasData;
    }

    get stats() {
        const { totalApplications, activeApplications, interviewRate, successRate } = this.analytics;
        return [
            { label: 'Applications', value: totalApplications, note: 'All time' },
            { label: 'Active', value: activeApplications, note: 'Not yet accepted or closed' },
            { label: 'Interview rate', value: formatPercent(interviewRate), note: 'Now interviewing or further' },
            { label: 'Success rate', value: formatPercent(successRate), note: 'Offers accepted' }
        ];
    }

    get statusBars() {
        return toStatusBars(this.analytics.statusBreakdown);
    }

    get trendColumns() {
        const largest = Math.max(1, ...this.trends.map((item) => item.count));
        return this.trends.map((item) => {
            const label = formatDate(`${item.month}-01`, { month: 'short' });
            return {
                ...item,
                label,
                title: `${label}: ${item.count}`,
                style: `height: ${(item.count / largest) * 85}%`
            };
        });
    }

    get trendDescription() {
        return this.trendColumns.map((column) => column.title).join(', ');
    }

    get lanes() {
        const term = this.searchTerm;
        return (this.analytics.pipeline || []).map((stage) => {
            const applications = stage.applications
                .filter((app) => !term || `${app.company} ${app.position}`.toLowerCase().includes(term))
                .map((app) => ({
                    ...app,
                    cssClass: `app-card${app.id === this.draggedId ? ' app-card-dragging' : ''}`,
                    menuLabel: `Change status of ${app.company}`,
                    salaryLabel: app.salary ? formatCurrency(app.salary) : '',
                    dateLabel: formatDate(app.applicationDate)
                }));
            return {
                name: stage.name,
                count: applications.length,
                isEmpty: applications.length === 0,
                applications,
                dotStyle: statusDotStyle(stage.name),
                cssClass: `lane${stage.name === this.dropStatus ? ' lane-over' : ''}`,
                moves: STATUSES.filter((status) => status !== stage.name).map((status) => ({
                    value: status,
                    label: `Move to ${status}`
                }))
            };
        });
    }

    get emptyLaneText() {
        return this.searchTerm ? 'No matches' : 'Nothing here';
    }

    get salaryStats() {
        const { averageSalary, minSalary, maxSalary } = this.analytics;
        const show = (value) => (value ? formatCurrency(value) : 'Not set');
        return [
            { label: 'Average salary listed', value: show(averageSalary) },
            { label: 'Lowest', value: show(minSalary) },
            { label: 'Highest', value: show(maxSalary) }
        ];
    }

    handleSearch(event) {
        this.searchTerm = (event.detail.value || '').trim().toLowerCase();
    }

    handleDragStart(event) {
        const { id, status } = event.currentTarget.dataset;
        event.dataTransfer?.setData('text/plain', id);
        this.draggedId = id;
        this.draggedFrom = status;
    }

    handleDragEnd() {
        this.draggedId = undefined;
        this.draggedFrom = undefined;
        this.dropStatus = undefined;
    }

    handleDragOver(event) {
        if (!this.draggedId) return;
        event.preventDefault();
        this.dropStatus = event.currentTarget.dataset.status;
    }

    handleDragLeave(event) {
        // Moving over a card inside the lane also fires dragleave
        if (!event.currentTarget.contains(event.relatedTarget)) {
            this.dropStatus = undefined;
        }
    }

    handleDrop(event) {
        event.preventDefault();
        const { status } = event.currentTarget.dataset;
        const { draggedId, draggedFrom } = this;
        this.handleDragEnd();
        if (draggedId && status !== draggedFrom) {
            this.changeStatus(draggedId, status);
        }
    }

    handleMenuSelect(event) {
        this.changeStatus(event.currentTarget.dataset.id, event.detail.value);
    }

    async changeStatus(recordId, status) {
        this.isLoading = true;
        try {
            // Validation rules decide which moves are allowed, so their message is shown as is
            await updateRecord({ fields: { Id: recordId, Status__c: status } });
            await this.refreshData();
            this.showToast('Status updated', `Moved to ${status}.`, 'success');
        } catch (error) {
            this.showToast('Status not changed', reduceError(error), 'error');
        } finally {
            this.isLoading = false;
        }
    }

    handleApplicationClick(event) {
        this[NavigationMixin.Navigate]({
            type: 'standard__recordPage',
            attributes: {
                recordId: event.currentTarget.dataset.id,
                objectApiName: 'Job_Application__c',
                actionName: 'view'
            }
        });
    }

    handleNewApplication() {
        this[NavigationMixin.Navigate]({
            type: 'standard__objectPage',
            attributes: { objectApiName: 'Job_Application__c', actionName: 'new' }
        });
    }

    refreshData() {
        return Promise.all([refreshApex(this.wiredAnalyticsResult), refreshApex(this.wiredTrendsResult)]);
    }

    async handleRefresh() {
        this.isLoading = true;
        try {
            await this.refreshData();
        } catch (error) {
            this.showToast('Refresh failed', reduceError(error), 'error');
        } finally {
            this.isLoading = false;
        }
    }

    handleExportData() {
        const rows = [['Company', 'Position', 'Status', 'Application Date', 'Salary']];
        this.analytics.pipeline.forEach((stage) => {
            stage.applications.forEach((app) => {
                rows.push([app.company, app.position, stage.name, app.applicationDate, app.salary]);
            });
        });
        downloadCsv(rows, 'job-applications');
    }

    showToast(title, message, variant) {
        this.dispatchEvent(new ShowToastEvent({ title, message, variant }));
    }
}
