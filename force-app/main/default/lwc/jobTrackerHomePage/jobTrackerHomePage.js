import { LightningElement, wire } from 'lwc';
import { NavigationMixin } from 'lightning/navigation';
import { refreshApex } from '@salesforce/apex';
import getApplicationAnalytics from '@salesforce/apex/ApplicationAnalyticsService.getApplicationAnalytics';
import getActionItems from '@salesforce/apex/ApplicationAnalyticsService.getActionItems';
import {
    statusColor, statusBadgeClass, relativeDay, daysFromToday, formatCurrency, roundRate, reduceError
} from 'c/jobTrackerUtils';

const ACTION_TYPES = {
    followUp: { icon: 'utility:call', label: 'Follow up' },
    interview: { icon: 'utility:event', label: 'Interview' },
    stale: { icon: 'utility:clock', label: 'No response yet' }
};

export default class JobTrackerHomePage extends NavigationMixin(LightningElement) {
    isLoading = true;
    hasError = false;
    errorMessage = '';
    currentTime = '';
    greeting = '';

    // Analytics data
    totalApplications = 0;
    activeApplications = 0;
    interviewRate = 0;
    successRate = 0;
    averageSalary = 0;
    maxSalary = 0;
    statusBreakdown = [];
    recentActivity = [];
    actionItems = [];
    actionItemsError = false;
    _wiredAnalytics;
    _wiredActions;

    // Animation counters
    _animatedTotal = 0;
    _animatedActive = 0;
    _animatedInterview = 0;
    _animatedSuccess = 0;

    // Quick action cards
    quickActions = [
        {
            id: 'new-app',
            title: 'New Application',
            description: 'Track a new job opportunity',
            icon: 'standard:opportunity',
            gradient: 'gradient-blue',
            action: 'newApplication'
        },
        {
            id: 'dashboard',
            title: 'Analytics Dashboard',
            description: 'Deep dive into your metrics',
            icon: 'standard:dashboard',
            gradient: 'gradient-purple',
            action: 'viewDashboard'
        },
        {
            id: 'calculator',
            title: 'Salary Calculator',
            description: 'Compare offers side by side',
            icon: 'standard:currency',
            gradient: 'gradient-green',
            action: 'salaryCalc'
        },
        {
            id: 'calendar',
            title: 'Interview Calendar',
            description: 'Upcoming interviews & prep',
            icon: 'standard:event',
            gradient: 'gradient-orange',
            action: 'viewCalendar'
        }
    ];

    connectedCallback() {
        this.updateGreeting();
        // eslint-disable-next-line @lwc/lwc/no-async-operation
        this._timeInterval = setInterval(() => this.updateGreeting(), 60000);
    }

    disconnectedCallback() {
        clearInterval(this._timeInterval);
        clearInterval(this._counterInterval);
    }

    updateGreeting() {
        const now = new Date();
        const hour = now.getHours();
        if (hour < 12) {
            this.greeting = 'Good Morning';
        } else if (hour < 17) {
            this.greeting = 'Good Afternoon';
        } else {
            this.greeting = 'Good Evening';
        }
        this.currentTime = now.toLocaleDateString('en-US', {
            weekday: 'long',
            year: 'numeric',
            month: 'long',
            day: 'numeric'
        });
    }

    @wire(getApplicationAnalytics)
    wiredAnalytics(result) {
        this._wiredAnalytics = result;
        if (result.data) {
            this.totalApplications = result.data.totalApplications || 0;
            this.activeApplications = result.data.activeApplications || 0;
            this.interviewRate = roundRate(result.data.interviewRate);
            this.successRate = roundRate(result.data.successRate);
            this.averageSalary = result.data.averageSalary || 0;
            this.maxSalary = result.data.maxSalary || 0;
            this.statusBreakdown = this.processStatusBreakdown(result.data.statusBreakdown || []);
            this.recentActivity = this.processRecentActivity(result.data.recentActivity || []);
            this.isLoading = false;
            this.hasError = false;
            this.animateCounters();
        } else if (result.error) {
            this.isLoading = false;
            this.hasError = true;
            this.errorMessage = reduceError(result.error, 'Unable to load analytics data');
        }
    }

    @wire(getActionItems)
    wiredActionItems(result) {
        this._wiredActions = result;
        if (result.data) {
            this.actionItemsError = false;
            this.actionItems = result.data.map((item, index) => {
                const type = ACTION_TYPES[item.type] || ACTION_TYPES.followUp;
                const when = item.type === 'stale'
                    ? `Applied ${relativeDay(item.dueDate).toLowerCase()}`
                    : this.describeDue(item);
                return {
                    ...item,
                    key: `${item.type}-${item.id}-${index}`,
                    icon: type.icon,
                    when,
                    label: type.label,
                    cssClass: `action-item action-${item.isOverdue ? 'overdue' : item.type}`
                };
            });
        } else if (result.error) {
            this.actionItemsError = true;
        }
    }

    describeDue(item) {
        if (!item.isOverdue) return relativeDay(item.dueDate);
        const days = Math.abs(daysFromToday(item.dueDate));
        return `Overdue by ${days} day${days === 1 ? '' : 's'}`;
    }

    processStatusBreakdown(breakdown) {
        const total = breakdown.reduce((sum, item) => sum + (item.count || 0), 0);
        return breakdown.map((item) => {
            const color = statusColor(item.label);
            const share = total > 0 ? (item.count / total) * 100 : 0;
            return {
                status: item.label,
                count: item.count,
                percentage: Math.round(share),
                dotStyle: `background-color: ${color};`,
                barStyle: `width: ${share}%; background-color: ${color};`
            };
        });
    }

    processRecentActivity(activity) {
        return activity.slice(0, 5).map((item) => ({
            id: item.id,
            company: item.title,
            position: item.subtitle,
            status: item.status,
            timeAgo: relativeDay(item.lastModified),
            statusClass: statusBadgeClass(item.status)
        }));
    }

    animateCounters() {
        clearInterval(this._counterInterval);
        if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
            this._animatedTotal = this.totalApplications;
            this._animatedActive = this.activeApplications;
            this._animatedInterview = this.interviewRate;
            this._animatedSuccess = this.successRate;
            return;
        }
        const duration = 1200;
        const steps = 40;
        const interval = duration / steps;
        let step = 0;

        const targets = {
            total: this.totalApplications,
            active: this.activeApplications,
            interview: this.interviewRate,
            success: this.successRate
        };

        // eslint-disable-next-line @lwc/lwc/no-async-operation
        this._counterInterval = setInterval(() => {
            step++;
            const progress = this.easeOutCubic(step / steps);

            this._animatedTotal = Math.round(targets.total * progress);
            this._animatedActive = Math.round(targets.active * progress);
            this._animatedInterview = Math.round(targets.interview * progress * 10) / 10;
            this._animatedSuccess = Math.round(targets.success * progress * 10) / 10;

            if (step >= steps) {
                clearInterval(this._counterInterval);
                this._animatedTotal = targets.total;
                this._animatedActive = targets.active;
                this._animatedInterview = targets.interview;
                this._animatedSuccess = targets.success;
            }
        }, interval);
    }

    easeOutCubic(t) {
        return 1 - Math.pow(1 - t, 3);
    }

    // Formatted display values
    get displayTotal() {
        return this._animatedTotal;
    }

    get displayActive() {
        return this._animatedActive;
    }

    get displayInterviewRate() {
        return `${this._animatedInterview}%`;
    }

    get displaySuccessRate() {
        return `${this._animatedSuccess}%`;
    }

    get formattedAvgSalary() {
        return this.averageSalary > 0 ? formatCurrency(this.averageSalary) : '—';
    }

    get formattedMaxSalary() {
        return this.maxSalary > 0 ? formatCurrency(this.maxSalary) : '—';
    }

    get hasStatusBreakdown() {
        return this.statusBreakdown.length > 0;
    }

    get hasRecentActivity() {
        return this.recentActivity.length > 0;
    }

    get hasActionItems() {
        return this.actionItems.length > 0;
    }

    get actionItemCount() {
        return this.actionItems.length;
    }

    get interviewRateCircleStyle() {
        const pct = this.interviewRate || 0;
        const deg = (pct / 100) * 360;
        return `background: conic-gradient(#3b82f6 ${deg}deg, #e2e8f0 ${deg}deg);`;
    }

    get successRateCircleStyle() {
        const pct = this.successRate || 0;
        const deg = (pct / 100) * 360;
        return `background: conic-gradient(#10b981 ${deg}deg, #e2e8f0 ${deg}deg);`;
    }

    // Navigation actions
    handleQuickAction(event) {
        const action = event.currentTarget.dataset.action;
        switch (action) {
            case 'newApplication':
                this.createNewApplication();
                break;
            case 'viewDashboard':
                this.navigateToTab('Job_Application_Analytics');
                break;
            case 'salaryCalc':
                this.navigateToTab('Salary_Calculator');
                break;
            case 'viewCalendar':
                this.navigateToTab('Interview_Calendar');
                break;
            default:
                break;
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

    createNewApplication() {
        this[NavigationMixin.Navigate]({
            type: 'standard__objectPage',
            attributes: {
                objectApiName: 'Job_Application__c',
                actionName: 'new'
            }
        });
    }

    navigateToTab(tabName) {
        this[NavigationMixin.Navigate]({
            type: 'standard__navItemPage',
            attributes: {
                apiName: tabName
            }
        });
    }

    navigateToListView() {
        this[NavigationMixin.Navigate]({
            type: 'standard__objectPage',
            attributes: {
                objectApiName: 'Job_Application__c',
                actionName: 'list'
            }
        });
    }

    async handleRetry() {
        this.isLoading = true;
        this.hasError = false;
        try {
            await Promise.all([refreshApex(this._wiredAnalytics), refreshApex(this._wiredActions)]);
        } catch (error) {
            this.hasError = true;
            this.errorMessage = reduceError(error, 'Unable to load analytics data');
        } finally {
            this.isLoading = false;
        }
    }
}
