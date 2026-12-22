import { LightningElement, wire } from 'lwc';
import { ShowToastEvent } from 'lightning/platformShowToastEvent';
import { NavigationMixin } from 'lightning/navigation';
import { updateRecord } from 'lightning/uiRecordApi';
import { refreshApex } from '@salesforce/apex';
import ID_FIELD from '@salesforce/schema/Job_Application__c.Id';
import STATUS_FIELD from '@salesforce/schema/Job_Application__c.Status__c';
import getApplicationAnalytics from '@salesforce/apex/ApplicationAnalyticsService.getApplicationAnalytics';
import {
    STATUSES,
    canMoveStatus,
    csvCell,
    errorMessage,
    formatCurrency,
    formatDate,
    formatPercent
} from 'c/jobUtils';

export default class ApplicationAnalyticsDashboard extends NavigationMixin(LightningElement) {
    analytics;
    error;
    isRefreshing = false;
    searchTerm = '';
    wiredAnalyticsResult;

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
        const { totalApplications, activeApplications, interviewRate, successRate, averageSalary, minSalary, maxSalary } =
            this.analytics;
        return [
            { label: 'Applications', value: totalApplications, note: `${activeApplications} active` },
            { label: 'Interview rate', value: formatPercent(interviewRate), note: 'Reached interviews or further' },
            { label: 'Success rate', value: formatPercent(successRate), note: 'Offers accepted' },
            {
                label: 'Average salary',
                value: maxSalary ? formatCurrency(averageSalary) : '–',
                note: maxSalary ? `${formatCurrency(minSalary)} to ${formatCurrency(maxSalary)}` : 'No salaries added yet'
            }
        ];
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
            await refreshApex(this.wiredAnalyticsResult);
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
