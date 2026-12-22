import { LightningElement, wire } from 'lwc';
import { ShowToastEvent } from 'lightning/platformShowToastEvent';
import { NavigationMixin } from 'lightning/navigation';
import { updateRecord } from 'lightning/uiRecordApi';
import { refreshApex } from '@salesforce/apex';
import getApplicationAnalytics from '@salesforce/apex/ApplicationAnalyticsService.getApplicationAnalytics';
import getApplicationTrends from '@salesforce/apex/ApplicationAnalyticsService.getApplicationTrends';
import {
    statusColor, statusIcon, allowedTransitions, relativeDay, formatDate,
    formatCurrency, roundRate, reduceError, csvCell
} from 'c/jobTrackerUtils';

const TREND_MONTHS = 6;

export default class ApplicationAnalyticsDashboard extends NavigationMixin(LightningElement) {
    trendMonths = TREND_MONTHS;
    analyticsData;
    trends = [];
    errorMessage = '';
    isRefreshing = false;
    searchTerm = '';
    draggedId;
    dropTarget;
    // Optimistic status changes, keyed by record Id, until the server data catches up
    pendingMoves = {};

    _wiredAnalytics;
    _wiredTrends;

    @wire(getApplicationAnalytics)
    wiredAnalytics(result) {
        this._wiredAnalytics = result;
        if (result.data) {
            this.analyticsData = result.data;
            this.errorMessage = '';
        } else if (result.error) {
            this.errorMessage = reduceError(result.error, 'Failed to load analytics data');
        }
    }

    @wire(getApplicationTrends, { timeframe: '$trendMonths' })
    wiredTrends(result) {
        this._wiredTrends = result;
        if (result.data) {
            this.trends = result.data;
        }
    }

    get isLoading() {
        return this.isRefreshing || (!this.analyticsData && !this.errorMessage);
    }

    get hasData() {
        return this.totalApplications > 0;
    }

    get showEmptyState() {
        return !!this.analyticsData && !this.hasData && !this.errorMessage;
    }

    get totalApplications() {
        return this.analyticsData?.totalApplications || 0;
    }

    get activeApplications() {
        return this.analyticsData?.activeApplications || 0;
    }

    get interviewRate() {
        return roundRate(this.analyticsData?.interviewRate);
    }

    get successRate() {
        return roundRate(this.analyticsData?.successRate);
    }

    get statusBreakdown() {
        const breakdown = this.analyticsData?.statusBreakdown || [];
        const max = Math.max(1, ...breakdown.map((item) => item.count));
        return breakdown.map((item) => ({
            ...item,
            colorStyle: `background-color: ${statusColor(item.label)}`,
            fillStyle: `width: ${(item.count / max) * 100}%; background-color: ${statusColor(item.label)}`
        }));
    }

    get trendBars() {
        const max = Math.max(1, ...this.trends.map((item) => item.count));
        return this.trends.map((item) => {
            const date = `${item.month}-01`;
            const label = formatDate(date, { month: 'long', year: 'numeric' });
            return {
                month: item.month,
                count: item.count,
                label: formatDate(date, { month: 'short' }),
                description: `${label}: ${item.count} application${item.count === 1 ? '' : 's'}`,
                // Leaves 1.5rem above the tallest bar for its value
                style: `height: calc((100% - 1.5rem) * ${item.count / max})`
            };
        });
    }

    get recentActivity() {
        return (this.analyticsData?.recentActivity || []).map((activity) => ({
            ...activity,
            icon: statusIcon(activity.status),
            iconStyle: `background-color: ${statusColor(activity.status)}`,
            timeAgo: relativeDay(activity.lastModified)
        }));
    }

    /** All applications, flattened, with any in-flight move applied. */
    get applications() {
        return (this.analyticsData?.pipeline || []).flatMap((stage) =>
            stage.applications.map((app) => ({
                ...app,
                status: this.pendingMoves[app.id] || stage.name
            }))
        );
    }

    get pipelineStages() {
        const term = this.searchTerm.trim().toLowerCase();
        const visible = this.applications.filter(
            (app) => !term || `${app.company} ${app.position}`.toLowerCase().includes(term)
        );
        const dragged = this.applications.find((app) => app.id === this.draggedId);
        const allowed = dragged ? allowedTransitions(dragged.status) : [];

        return (this.analyticsData?.pipeline || []).map((stage) => {
            const applications = visible
                .filter((app) => app.status === stage.name)
                .map((app) => ({
                    ...app,
                    isMoving: !!this.pendingMoves[app.id],
                    dateFormatted: formatDate(app.applicationDate),
                    salaryFormatted: app.salary ? formatCurrency(app.salary) : '',
                    moveLabel: `Move ${app.company}`,
                    moveOptions: allowedTransitions(app.status).map((status) => ({
                        value: status,
                        label: `Move to ${status}`
                    }))
                }));
            const canDrop = allowed.includes(stage.name);
            let cssClass = 'pipeline-stage';
            if (dragged && dragged.status !== stage.name) cssClass += canDrop ? ' can-drop' : ' no-drop';
            if (canDrop && this.dropTarget === stage.name) cssClass += ' drop-target';
            return {
                name: stage.name,
                count: applications.length,
                applications,
                isEmpty: applications.length === 0,
                cssClass,
                headerStyle: `border-top-color: ${statusColor(stage.name)}`
            };
        });
    }

    get averageSalary() {
        return formatCurrency(this.analyticsData?.averageSalary);
    }

    get highestSalary() {
        return formatCurrency(this.analyticsData?.highestSalary);
    }

    get salaryRange() {
        const { minSalary, maxSalary } = this.analyticsData || {};
        return maxSalary ? `${formatCurrency(minSalary)} – ${formatCurrency(maxSalary)}` : 'No data';
    }

    handleSearch(event) {
        this.searchTerm = event.target.value || '';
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

    handleDragStart(event) {
        this.draggedId = event.currentTarget.dataset.id;
        event.dataTransfer.effectAllowed = 'move';
        // Firefox only starts a drag once data has been set
        event.dataTransfer.setData('text/plain', this.draggedId);
    }

    handleDragEnd() {
        this.draggedId = undefined;
        this.dropTarget = undefined;
    }

    handleDragOver(event) {
        const status = event.currentTarget.dataset.status;
        const dragged = this.applications.find((app) => app.id === this.draggedId);
        if (dragged && allowedTransitions(dragged.status).includes(status)) {
            event.preventDefault();
            this.dropTarget = status;
        } else {
            this.dropTarget = undefined;
        }
    }

    handleDrop(event) {
        event.preventDefault();
        const recordId = this.draggedId;
        const status = event.currentTarget.dataset.status;
        this.handleDragEnd();
        return this.moveApplication(recordId, status);
    }

    // Keyboard and touch alternative to dragging
    handleMoveSelect(event) {
        return this.moveApplication(event.currentTarget.dataset.id, event.detail.value);
    }

    async moveApplication(recordId, status) {
        const app = this.applications.find((item) => item.id === recordId);
        if (!app || this.pendingMoves[recordId] || !allowedTransitions(app.status).includes(status)) return;

        this.pendingMoves = { ...this.pendingMoves, [recordId]: status };
        try {
            await updateRecord({ fields: { Id: recordId, Status__c: status } });
            this.showToast('Status updated', `${app.company} moved to ${status}`, 'success');
            await refreshApex(this._wiredAnalytics);
        } catch (error) {
            this.showToast('Could not update status', reduceError(error), 'error');
        } finally {
            const { [recordId]: finished, ...remaining } = this.pendingMoves; // eslint-disable-line no-unused-vars
            this.pendingMoves = remaining;
        }
    }

    async handleRefresh() {
        this.isRefreshing = true;
        try {
            await Promise.all([refreshApex(this._wiredAnalytics), refreshApex(this._wiredTrends)]);
        } catch (error) {
            this.errorMessage = reduceError(error, 'Failed to refresh analytics');
        } finally {
            this.isRefreshing = false;
        }
    }

    handleExportData() {
        const url = window.URL.createObjectURL(new Blob([this.generateCSVData()], { type: 'text/csv' }));
        const link = document.createElement('a');
        link.href = url;
        link.download = `job-applications-${new Date().toISOString().split('T')[0]}.csv`;
        link.click();
        window.URL.revokeObjectURL(url);
        this.showToast('Export ready', `${this.applications.length} applications exported`, 'success');
    }

    generateCSVData() {
        const rows = this.applications.map((app) => [
            app.company, app.position, app.status, app.applicationDate, app.salary
        ]);
        return [['Company', 'Position', 'Status', 'Application Date', 'Salary'], ...rows]
            .map((row) => row.map(csvCell).join(','))
            .join('\n');
    }

    showToast(title, message, variant) {
        this.dispatchEvent(new ShowToastEvent({ title, message, variant }));
    }
}
