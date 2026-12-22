import { LightningElement, wire } from 'lwc';
import { ShowToastEvent } from 'lightning/platformShowToastEvent';
import { NavigationMixin } from 'lightning/navigation';
import { refreshApex } from '@salesforce/apex';
import getApplicationAnalytics from '@salesforce/apex/ApplicationAnalyticsService.getApplicationAnalytics';

// One entry per Status__c value, used by the chart, the pipeline and the activity list
const STATUS_STYLES = {
    Saved: { color: '#64748b', tint: '#f1f5f9', icon: 'utility:bookmark' },
    Applying: { color: '#0d9488', tint: '#ccfbf1', icon: 'utility:edit' },
    Applied: { color: '#2563eb', tint: '#dbeafe', icon: 'utility:send' },
    Interviewing: { color: '#d97706', tint: '#fef3c7', icon: 'utility:people' },
    Negotiating: { color: '#9333ea', tint: '#f3e8ff', icon: 'utility:comments' },
    Accepted: { color: '#059669', tint: '#d1fae5', icon: 'utility:success' },
    Closed: { color: '#475569', tint: '#e2e8f0', icon: 'utility:close' }
};
const STATUS_ORDER = Object.keys(STATUS_STYLES);

export default class ApplicationAnalyticsDashboard extends NavigationMixin(LightningElement) {
    
    // Component state
    isLoading = true;
    errorMessage = '';
    analyticsData = {};
    
    // Wired data
    wiredAnalyticsResult;
    
    // Wire to get analytics data
    @wire(getApplicationAnalytics)
    wiredAnalytics(result) {
        this.wiredAnalyticsResult = result;
        this.isLoading = !result.data && !result.error;
        if (result.data) {
            this.analyticsData = result.data;
            this.errorMessage = '';
        } else if (result.error) {
            this.errorMessage = 'Failed to load analytics data';
            console.error('Analytics error:', result.error);
        }
    }
    
    // Computed properties for metrics
    get totalApplications() {
        return this.analyticsData.totalApplications || 0;
    }
    
    get activeApplications() {
        return this.analyticsData.activeApplications || 0;
    }
    
    get interviewRate() {
        const rate = this.analyticsData.interviewRate || 0;
        return Math.round(rate * 10) / 10; // Round to 1 decimal place
    }
    
    get successRate() {
        const rate = this.analyticsData.successRate || 0;
        return Math.round(rate * 10) / 10;
    }
    
    get statusBreakdown() {
        const total = this.totalApplications;
        
        return [...(this.analyticsData.statusBreakdown || [])]
            .sort((a, b) => STATUS_ORDER.indexOf(a.label) - STATUS_ORDER.indexOf(b.label))
            .map(item => {
                const percentage = total > 0 ? (item.count / total) * 100 : 0;
                const { color } = this.getStatusStyle(item.label);
                return {
                    ...item,
                    colorStyle: `background-color: ${color}`,
                    fillStyle: `width: ${percentage}%; background-color: ${color}`
                };
            });
    }
    
    get recentActivity() {
        return (this.analyticsData.recentActivity || []).map(activity => {
            const { icon, tint } = this.getStatusStyle(activity.status);
            return {
                ...activity,
                icon,
                iconStyle: `background-color: ${tint}`,
                timeAgo: this.formatTimeAgo(activity.lastModified)
            };
        });
    }
    
    get pipelineStages() {
        return (this.analyticsData.pipeline || []).map(stage => ({
            ...stage,
            isEmpty: stage.applications.length === 0,
            countStyle: `background-color: ${this.getStatusStyle(stage.name).color}`,
            applications: stage.applications.map(app => ({
                ...app,
                dateFormatted: this.formatDate(app.applicationDate)
            }))
        }));
    }
    
    get hasData() {
        return this.totalApplications > 0;
    }
    
    getStatusStyle(status) {
        return STATUS_STYLES[status] || STATUS_STYLES.Closed;
    }
    
    get averageSalary() {
        const avg = this.analyticsData.averageSalary || 0;
        return this.formatCurrency(avg);
    }
    
    get highestSalary() {
        const highest = this.analyticsData.highestSalary || 0;
        return this.formatCurrency(highest);
    }
    
    get salaryRange() {
        const min = this.analyticsData.minSalary || 0;
        const max = this.analyticsData.maxSalary || 0;
        
        if (min === 0 && max === 0) {
            return 'No data';
        }
        
        return `${this.formatCurrency(min)} - ${this.formatCurrency(max)}`;
    }
    
    get showEmptyState() {
        return this.totalApplications === 0 && !this.isLoading && !this.errorMessage;
    }
    
    // Event handlers
    handleApplicationClick(event) {
        const applicationId = event.currentTarget.dataset.id;
        
        this[NavigationMixin.Navigate]({
            type: 'standard__recordPage',
            attributes: {
                recordId: applicationId,
                objectApiName: 'Job_Application__c',
                actionName: 'view'
            }
        });
    }
    
    handleNewApplication() {
        this[NavigationMixin.Navigate]({
            type: 'standard__objectPage',
            attributes: {
                objectApiName: 'Job_Application__c',
                actionName: 'new'
            }
        });
    }
    
    async handleRefresh() {
        this.isLoading = true;
        this.errorMessage = '';
        
        try {
            await refreshApex(this.wiredAnalyticsResult);
            this.showToast('Success', 'Analytics refreshed successfully', 'success');
        } catch (error) {
            this.errorMessage = 'Failed to refresh analytics';
            this.showToast('Error', 'Failed to refresh analytics', 'error');
            console.error('Refresh error:', error);
        } finally {
            this.isLoading = false;
        }
    }
    
    handleExportData() {
        // Create CSV data
        const csvData = this.generateCSVData();
        
        // Create and download file
        const blob = new Blob([csvData], { type: 'text/csv' });
        const url = window.URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `job-applications-${this.formatDateForFilename(new Date())}.csv`;
        link.click();
        window.URL.revokeObjectURL(url);
        
        this.showToast('Success', 'Analytics data exported successfully', 'success');
    }
    
    // Utility methods
    formatCurrency(amount) {
        if (!amount || amount === 0) {
            return '$0';
        }
        
        return new Intl.NumberFormat('en-US', {
            style: 'currency',
            currency: 'USD',
            minimumFractionDigits: 0,
            maximumFractionDigits: 0
        }).format(amount);
    }
    
    formatDate(dateString) {
        if (!dateString) return '';
        
        // Apex dates have no time and parse as midnight UTC, which is the day before in the Americas
        return new Date(dateString).toLocaleDateString('en-US', {
            month: 'short',
            day: 'numeric',
            timeZone: 'UTC'
        });
    }
    
    formatTimeAgo(dateString) {
        if (!dateString) return '';
        
        const date = new Date(dateString);
        const now = new Date();
        const diffInSeconds = Math.floor((now - date) / 1000);
        
        if (diffInSeconds < 60) {
            return 'Just now';
        } else if (diffInSeconds < 3600) {
            const minutes = Math.floor(diffInSeconds / 60);
            return `${minutes} minute${minutes > 1 ? 's' : ''} ago`;
        } else if (diffInSeconds < 86400) {
            const hours = Math.floor(diffInSeconds / 3600);
            return `${hours} hour${hours > 1 ? 's' : ''} ago`;
        } else {
            const days = Math.floor(diffInSeconds / 86400);
            return `${days} day${days > 1 ? 's' : ''} ago`;
        }
    }
    
    formatDateForFilename(date) {
        return date.toISOString().split('T')[0];
    }
    
    generateCSVData() {
        const rows = [['Company', 'Position', 'Status', 'Application Date', 'Salary']];
        
        this.pipelineStages.forEach(stage => {
            stage.applications.forEach(app => {
                rows.push([app.company, app.position, stage.name, app.applicationDate, app.salary]);
            });
        });
        
        return rows.map(row => row.map(value => this.toCSVValue(value)).join(',')).join('\n');
    }
    
    toCSVValue(value) {
        let text = String(value ?? '');
        // Spreadsheets run cells that start with these as formulas
        if (/^[=+\-@]/.test(text)) {
            text = `'${text}`;
        }
        return `"${text.replace(/"/g, '""')}"`;
    }
    
    showToast(title, message, variant) {
        this.dispatchEvent(new ShowToastEvent({
            title,
            message,
            variant
        }));
    }
}
