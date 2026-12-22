import { LightningElement, wire } from 'lwc';
import { ShowToastEvent } from 'lightning/platformShowToastEvent';
import { NavigationMixin } from 'lightning/navigation';
import { updateRecord } from 'lightning/uiRecordApi';
import { refreshApex } from '@salesforce/apex';
import getApplicationAnalytics from '@salesforce/apex/ApplicationAnalyticsService.getApplicationAnalytics';
import getApplicationTrends from '@salesforce/apex/ApplicationAnalyticsService.getApplicationTrends';
import {
    allowedNextStatuses,
    errorMessage,
    formatCurrency,
    formatDay,
    formatPercent,
    toDayValue
} from 'c/trackerUtils';

const TREND_MONTHS = 6;

/** Quotes a CSV value, and stops spreadsheets from running text that starts like a formula. */
function csvCell(value) {
    const text = value === null || value === undefined ? '' : String(value);
    const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
    return `"${safe.replace(/"/g, '""')}"`;
}

export default class ApplicationAnalyticsDashboard extends NavigationMixin(LightningElement) {
    // Reaches back into the month before the first one shown, so no shown month is cut short
    trendTimeframe = TREND_MONTHS;
    searchTerm = '';
    draggedId = null;
    savingId = null;
    isRefreshing = false;

    wiredAnalytics = {};
    wiredTrends = {};
    refreshed = new Set();

    @wire(getApplicationAnalytics)
    handleAnalytics(result) {
        this.receive('wiredAnalytics', result);
    }

    @wire(getApplicationTrends, { timeframe: '$trendTimeframe' })
    handleTrends(result) {
        this.receive('wiredTrends', result);
    }

    /** Shows cached data straight away, then refreshes once to pick up changes made on other pages. */
    receive(name, result) {
        this[name] = result;
        if (result.data && !this.refreshed.has(name)) {
            this.refreshed.add(name);
            refreshApex(result);
        }
    }

    get isLoading() {
        return this.isRefreshing || (!this.wiredAnalytics.data && !this.wiredAnalytics.error);
    }

    get loadError() {
        return this.wiredAnalytics.error ? errorMessage(this.wiredAnalytics.error) : null;
    }

    get trendError() {
        return this.wiredTrends.error ? errorMessage(this.wiredTrends.error) : null;
    }

    get analytics() {
        return this.wiredAnalytics.data || {};
    }

    get hasNoApplications() {
        return !this.analytics.totalApplications;
    }

    get isSaving() {
        return this.savingId !== null;
    }

    get stats() {
        const data = this.analytics;
        const submitted = data.submittedApplications || 0;
        const ofSubmitted = submitted ? `of ${submitted} submitted` : 'Nothing submitted yet';
        const hasSalary = data.maxSalary > 0;
        return [
            { label: 'Active applications', value: data.activeApplications || 0, note: `of ${data.totalApplications} total` },
            { label: 'Interview rate', value: formatPercent(data.interviewRate), note: ofSubmitted },
            { label: 'Offers accepted', value: formatPercent(data.successRate), note: ofSubmitted },
            {
                label: 'Average salary',
                value: hasSalary ? formatCurrency(data.averageSalary) : 'None yet',
                note: hasSalary
                    ? `${formatCurrency(data.minSalary)} to ${formatCurrency(data.maxSalary)}`
                    : 'Add a salary to compare'
            }
        ];
    }

    get statusBars() {
        const breakdown = this.analytics.statusBreakdown || [];
        const largest = Math.max(1, ...breakdown.map((item) => item.count));
        return breakdown.map((item) => ({
            ...item,
            style: `width: ${(item.count / largest) * 100}%`,
            tooltip: `${item.label}: ${formatPercent((item.count / this.analytics.totalApplications) * 100)} of applications`
        }));
    }

    get months() {
        const counts = new Map((this.wiredTrends.data || []).map((item) => [item.month, item.count]));
        const today = new Date();
        const months = Array.from({ length: TREND_MONTHS }, (_, index) => {
            const month = new Date(today.getFullYear(), today.getMonth() - (TREND_MONTHS - 1 - index), 1);
            const key = toDayValue(month).slice(0, 7);
            return { key, month, count: counts.get(key) || 0 };
        });
        const largest = Math.max(1, ...months.map((item) => item.count));
        return months.map(({ key, month, count }) => ({
            key,
            count,
            label: month.toLocaleDateString('en-US', { month: 'short' }),
            style: `height: ${(count / largest) * 100}%`,
            tooltip: `${month.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}: ${count}`
        }));
    }

    get draggedStage() {
        return this.draggedId ? this.findStage(this.draggedId) : null;
    }

    get stages() {
        const term = this.searchTerm.trim().toLowerCase();
        const matches = (app) => !term || `${app.company} ${app.position}`.toLowerCase().includes(term);
        const draggedStage = this.draggedStage;
        const openStages = draggedStage ? allowedNextStatuses(draggedStage) : [];

        return (this.analytics.pipeline || []).map((stage) => {
            const moves = allowedNextStatuses(stage.name);
            const applications = stage.applications.filter(matches).map((app) => ({
                ...app,
                moves,
                moveLabel: `Move ${app.company} to another stage`,
                detail: [formatDay(app.applicationDate), app.salary ? formatCurrency(app.salary) : '']
                    .filter(Boolean)
                    .join(' • '),
                cssClass: app.id === this.savingId ? 'job job-saving' : 'job'
            }));

            let cssClass = 'stage';
            if (openStages.includes(stage.name)) {
                cssClass += ' stage-open';
            } else if (draggedStage && draggedStage !== stage.name) {
                cssClass += ' stage-blocked';
            }
            return { name: stage.name, count: applications.length, applications, cssClass };
        });
    }

    findStage(applicationId) {
        const stage = (this.analytics.pipeline || []).find((item) =>
            item.applications.some((app) => app.id === applicationId)
        );
        return stage ? stage.name : null;
    }

    handleSearch(event) {
        this.searchTerm = event.detail.value || '';
    }

    handleDragStart(event) {
        this.draggedId = event.currentTarget.dataset.id;
        if (event.dataTransfer) {
            event.dataTransfer.effectAllowed = 'move';
            // Firefox only starts a drag once data is set
            event.dataTransfer.setData('text/plain', this.draggedId);
        }
    }

    handleDragEnd() {
        this.draggedId = null;
    }

    handleDragOver(event) {
        const target = event.currentTarget.dataset.stage;
        if (this.draggedStage && !this.isSaving && allowedNextStatuses(this.draggedStage).includes(target)) {
            event.preventDefault(); // allows the drop
        }
    }

    handleDrop(event) {
        event.preventDefault();
        const applicationId = this.draggedId;
        this.draggedId = null;
        return this.moveApplication(applicationId, event.currentTarget.dataset.stage);
    }

    handleMoveSelect(event) {
        const select = event.currentTarget;
        const status = select.value;
        select.value = '';
        return this.moveApplication(select.dataset.id, status);
    }

    async moveApplication(applicationId, status) {
        const current = applicationId && this.findStage(applicationId);
        if (!current || this.isSaving || !allowedNextStatuses(current).includes(status)) {
            return;
        }

        this.savingId = applicationId;
        try {
            await updateRecord({ fields: { Id: applicationId, Status__c: status } });
            this.toast(`Moved to ${status}`, '', 'success');
            await this.refreshAll();
        } catch (error) {
            this.toast("Couldn't move the application", errorMessage(error), 'error');
        } finally {
            this.savingId = null;
        }
    }

    refreshAll() {
        return Promise.all(
            [this.wiredAnalytics, this.wiredTrends]
                .filter((result) => result.data || result.error)
                .map((result) => refreshApex(result))
        );
    }

    async handleRefresh() {
        this.isRefreshing = true;
        try {
            await this.refreshAll();
        } catch (error) {
            // The wire result carries the error, and the error panel shows it
        } finally {
            this.isRefreshing = false;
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

    handleNewApplication() {
        this[NavigationMixin.Navigate]({
            type: 'standard__objectPage',
            attributes: { objectApiName: 'Job_Application__c', actionName: 'new' }
        });
    }

    handleExport() {
        const rows = [['Company', 'Position', 'Status', 'Application date', 'Salary']];
        (this.analytics.pipeline || []).forEach((stage) => {
            stage.applications.forEach((app) => {
                rows.push([app.company, app.position, stage.name, app.applicationDate, app.salary]);
            });
        });
        const csv = rows.map((row) => row.map(csvCell).join(',')).join('\r\n');

        const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
        const link = document.createElement('a');
        link.href = url;
        link.download = `job-applications-${toDayValue(new Date())}.csv`;
        link.click();
        URL.revokeObjectURL(url);
    }

    toast(title, message, variant) {
        this.dispatchEvent(new ShowToastEvent({ title, message, variant }));
    }
}
