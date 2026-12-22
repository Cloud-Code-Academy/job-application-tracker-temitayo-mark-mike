import { LightningElement, wire } from 'lwc';
import { ShowToastEvent } from 'lightning/platformShowToastEvent';
import { NavigationMixin } from 'lightning/navigation';
import { updateRecord } from 'lightning/uiRecordApi';
import { refreshApex } from '@salesforce/apex';
import ID_FIELD from '@salesforce/schema/Job_Application__c.Id';
import STATUS_FIELD from '@salesforce/schema/Job_Application__c.Status__c';
import getApplicationAnalytics from '@salesforce/apex/ApplicationAnalyticsService.getApplicationAnalytics';
import getApplicationTrends from '@salesforce/apex/ApplicationAnalyticsService.getApplicationTrends';
import {
    STATUSES,
    canMoveStatus,
    csvCell,
    errorMessage,
    formatCurrency,
    formatDate,
    formatPercent,
    toUserTime
} from 'c/jobUtils';

const TREND_MONTHS = 6;

export default class ApplicationAnalyticsDashboard extends NavigationMixin(LightningElement) {
    analytics;
    error;
    isRefreshing = false;
    searchTerm = '';
    wiredAnalyticsResult;

    trends;
    wiredTrendsResult;

    // The card being dragged, and the card being saved
    dragged;
    movingId;

    @wire(getApplicationAnalytics)
    wiredAnalytics(result) {
        this.wiredAnalyticsResult = result;
        if (result.data) {
            this.analytics = result.data;
            this.error = undefined;
        } else if (result.error) {
            this.error = errorMessage(result.error, 'Your applications could not be loaded.');
        }
    }

    // The chart is an extra: if it can't load, the rest of the page still works
    @wire(getApplicationTrends, { timeframe: TREND_MONTHS })
    wiredTrends(result) {
        this.wiredTrendsResult = result;
        if (result.data) this.trends = result.data;
    }

    get isLoading() {
        return !this.analytics && !this.error;
    }

    get hasApplications() {
        return this.analytics?.totalApplications > 0;
    }

    get showEmptyState() {
        return this.analytics?.totalApplications === 0;
    }

    get cannotExport() {
        return !this.hasApplications;
    }

    get stats() {
        const { totalApplications, activeApplications, submittedApplications, interviewRate, successRate, averageSalary, minSalary, maxSalary } =
            this.analytics;
        return [
            { label: 'Applications', value: totalApplications, note: `${activeApplications} active` },
            { label: 'Interview rate', value: formatPercent(interviewRate), note: `Of ${submittedApplications} submitted` },
            { label: 'Success rate', value: formatPercent(successRate), note: `Of ${submittedApplications} submitted` },
            {
                label: 'Average salary',
                value: maxSalary ? formatCurrency(averageSalary) : '–',
                note: maxSalary ? `${formatCurrency(minSalary)} to ${formatCurrency(maxSalary)}` : 'No salaries added yet'
            }
        ];
    }

    /** The last six months, oldest first. Apex leaves out months with no applications. */
    get months() {
        const counts = new Map(this.trends.map((item) => [item.month, item.count]));
        const now = toUserTime(new Date());
        const months = [];
        for (let ago = TREND_MONTHS - 1; ago >= 0; ago--) {
            const date = new Date(now.getFullYear(), now.getMonth() - ago, 1);
            const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
            months.push({
                key,
                label: date.toLocaleDateString('en-US', { month: 'short' }),
                name: date.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }),
                count: counts.get(key) || 0
            });
        }
        const highest = Math.max(...months.map((month) => month.count), 1);
        return months.map((month) => ({
            ...month,
            title: `${month.name}: ${month.count}`,
            style: `height: ${(month.count / highest) * 100}%`
        }));
    }

    get stages() {
        const term = this.searchTerm.trim().toLowerCase();
        return this.analytics.pipeline.map((stage) => {
            const applications = stage.applications
                .filter((app) => !term || `${app.company} ${app.position}`.toLowerCase().includes(term))
                .map((app) => this.toCard(app, stage.name));
            const isOrigin = this.dragged?.status === stage.name;
            const accepts = this.dragged && canMoveStatus(this.dragged.status, stage.name);
            let className = 'stage';
            if (accepts) className += ' stage-open';
            else if (this.dragged && !isOrigin) className += ' stage-blocked';
            return {
                name: stage.name,
                count: applications.length,
                label: `${stage.name}, ${applications.length} applications`,
                className,
                applications,
                isEmpty: applications.length === 0
            };
        });
    }

    toCard(app, status) {
        return {
            id: app.id,
            company: app.company,
            position: app.position,
            status,
            date: app.applicationDate ? `Applied ${formatDate(app.applicationDate, { month: 'short', day: 'numeric' })}` : '',
            salary: app.salary ? formatCurrency(app.salary) : '',
            className: app.id === this.movingId ? 'job job-moving' : 'job',
            menuLabel: `Move ${app.company} to another stage`,
            moves: STATUSES.filter((target) => canMoveStatus(status, target))
        };
    }

    handleSearch(event) {
        this.searchTerm = event.detail.value || '';
    }

    // ----- Moving a card: drag and drop, or the card's menu for keyboard and touch -----

    handleDragStart(event) {
        const { id, status } = event.currentTarget.dataset;
        this.dragged = { id, status };
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', id);
    }

    handleDragEnd() {
        this.dragged = undefined;
    }

    handleDragOver(event) {
        if (this.dragged && canMoveStatus(this.dragged.status, event.currentTarget.dataset.status)) {
            event.preventDefault(); // marks the column as a valid drop target
        }
    }

    handleDrop(event) {
        event.preventDefault();
        const target = event.currentTarget.dataset.status;
        const dragged = this.dragged;
        this.dragged = undefined;
        if (dragged && canMoveStatus(dragged.status, target)) {
            this.moveApplication(dragged.id, target);
        }
    }

    handleMoveSelect(event) {
        this.moveApplication(event.currentTarget.dataset.id, event.detail.value);
    }

    async moveApplication(id, status) {
        if (this.movingId) return;
        this.movingId = id;
        try {
            await updateRecord({
                fields: { [ID_FIELD.fieldApiName]: id, [STATUS_FIELD.fieldApiName]: status }
            });
            this.toast(`Moved to ${status}`, 'Follow-up tasks for this stage were added.', 'success');
        } catch (error) {
            this.toast("Couldn't move this application", errorMessage(error), 'error');
            this.movingId = undefined;
            return;
        }
        await this.refresh();
        this.movingId = undefined;
    }

    async refresh() {
        try {
            await Promise.all([refreshApex(this.wiredAnalyticsResult), refreshApex(this.wiredTrendsResult)]);
        } catch (error) {
            this.toast("Couldn't refresh", errorMessage(error), 'error');
        }
    }

    async handleRefresh() {
        this.isRefreshing = true;
        await this.refresh();
        this.isRefreshing = false;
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

    handleNewApplication() {
        this[NavigationMixin.Navigate]({
            type: 'standard__objectPage',
            attributes: { objectApiName: 'Job_Application__c', actionName: 'new' }
        });
    }

    handleExport() {
        const rows = [['Company', 'Position', 'Status', 'Application date', 'Salary']];
        this.analytics.pipeline.forEach((stage) => {
            stage.applications.forEach((app) => {
                rows.push([app.company, app.position, stage.name, app.applicationDate, app.salary]);
            });
        });
        const csv = rows.map((row) => row.map(csvCell).join(',')).join('\r\n');
        const link = document.createElement('a');
        // The byte-order mark makes Excel read accented names correctly
        link.href = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' }));
        link.download = `job-applications-${new Date().toISOString().slice(0, 10)}.csv`;
        link.click();
        URL.revokeObjectURL(link.href);
    }

    toast(title, message, variant) {
        this.dispatchEvent(new ShowToastEvent({ title, message, variant }));
    }
}
