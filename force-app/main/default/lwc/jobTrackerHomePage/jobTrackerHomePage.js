import { LightningElement, wire } from 'lwc';
import { NavigationMixin } from 'lightning/navigation';
import { refreshApex } from '@salesforce/apex';
import getApplicationAnalytics from '@salesforce/apex/ApplicationAnalyticsService.getApplicationAnalytics';
import getFollowUps from '@salesforce/apex/ApplicationAnalyticsService.getFollowUps';
import getUpcomingInterviews from '@salesforce/apex/InterviewCalendarService.getUpcomingInterviews';
import {
    daysFromToday,
    formatCurrency,
    formatPercent,
    reduceError,
    relativeDay,
    statusDotStyle,
    toStatusBars
} from 'c/trackerUtils';

const UPCOMING_DAYS = 7;
const TABS = {
    analytics: 'Job_Application_Analytics',
    calculator: 'Salary_Calculator',
    calendar: 'Interview_Calendar'
};

export default class JobTrackerHomePage extends NavigationMixin(LightningElement) {
    isLoading = true;
    errorMessage;
    analytics;
    followUps = [];
    interviews = [];
    wiredAnalyticsResult;

    quickActions = [
        { id: 'new', title: 'Add application', description: 'Track a new opportunity', icon: 'utility:add' },
        { id: 'analytics', title: 'Analytics', description: 'See and move your pipeline', icon: 'utility:chart' },
        { id: 'calculator', title: 'Salary calculator', description: 'Compare two offers', icon: 'utility:moneybag' },
        { id: 'calendar', title: 'Interview calendar', description: 'Schedule and prepare', icon: 'utility:event' }
    ];

    @wire(getApplicationAnalytics)
    wiredAnalytics(result) {
        this.wiredAnalyticsResult = result;
        if (result.data) {
            this.analytics = result.data;
            this.errorMessage = undefined;
            this.isLoading = false;
        } else if (result.error) {
            this.errorMessage = reduceError(result.error);
            this.isLoading = false;
        }
    }

    // These two only feed "Next up"; if one fails the rest of the page still works
    @wire(getFollowUps)
    wiredFollowUps({ data }) {
        this.followUps = data || [];
    }

    @wire(getUpcomingInterviews)
    wiredInterviews({ data }) {
        this.interviews = data || [];
    }

    get todayLabel() {
        return new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
    }

    get greeting() {
        const hour = new Date().getHours();
        if (hour < 12) return 'Good morning';
        return hour < 17 ? 'Good afternoon' : 'Good evening';
    }

    get summary() {
        const parts = [];
        const late = this.followUps.filter((app) => daysFromToday(app.Follow_Up_Date__c) <= 0).length;
        if (this.interviews.length) {
            parts.push(`Your next interview is ${relativeDay(this.interviews[0].startTime).toLowerCase()}.`);
        }
        if (late) {
            parts.push(`${late} follow-up${late === 1 ? ' is' : 's are'} due.`);
        }
        return parts.join(' ') || 'Your job search at a glance.';
    }

    get isEmpty() {
        return !this.analytics?.totalApplications;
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

    get averageSalary() {
        return this.analytics.averageSalary ? formatCurrency(this.analytics.averageSalary) : 'Not set';
    }

    get highestSalary() {
        return this.analytics.maxSalary ? formatCurrency(this.analytics.maxSalary) : 'Not set';
    }

    get recentActivity() {
        return (this.analytics.recentActivity || []).map((item) => ({
            ...item,
            dotStyle: statusDotStyle(item.status),
            when: relativeDay(item.lastModified)
        }));
    }

    get nextUp() {
        const interviews = this.interviews
            .filter((event) => daysFromToday(event.startTime) <= UPCOMING_DAYS)
            .map((event) => ({
                key: event.id,
                recordId: event.id,
                objectName: 'Event',
                kind: 'Interview',
                icon: 'utility:event',
                title: event.subject,
                subtitle: new Date(event.startTime).toLocaleTimeString('en-US', {
                    hour: 'numeric',
                    minute: '2-digit'
                }),
                date: event.startTime
            }));
        const followUps = this.followUps.map((app) => ({
            key: `follow-${app.Id}`,
            recordId: app.Id,
            objectName: 'Job_Application__c',
            kind: 'Follow-up',
            icon: 'utility:reminder',
            title: `Follow up with ${app.Company_Name__c}`,
            subtitle: app.Position_Title__c,
            date: app.Follow_Up_Date__c
        }));
        return [...interviews, ...followUps]
            .map((item) => ({ ...item, days: daysFromToday(item.date) }))
            .sort((a, b) => a.days - b.days)
            .slice(0, 6)
            .map((item) => {
                const late = item.days < 0;
                let tone = '';
                if (late) tone = ' is-late';
                else if (item.days <= 1) tone = ' is-soon';
                return {
                    ...item,
                    when: late ? `${-item.days} day${item.days === -1 ? '' : 's'} late` : relativeDay(item.date),
                    whenClass: `row-meta${tone}`
                };
            });
    }

    handleQuickAction(event) {
        const { action } = event.currentTarget.dataset;
        if (TABS[action]) {
            this[NavigationMixin.Navigate]({
                type: 'standard__navItemPage',
                attributes: { apiName: TABS[action] }
            });
            return;
        }
        this[NavigationMixin.Navigate]({
            type: 'standard__objectPage',
            attributes: {
                objectApiName: 'Job_Application__c',
                actionName: action === 'new' ? 'new' : 'list'
            }
        });
    }

    handleOpenRecord(event) {
        const { id, object } = event.currentTarget.dataset;
        this[NavigationMixin.Navigate]({
            type: 'standard__recordPage',
            attributes: { recordId: id, objectApiName: object, actionName: 'view' }
        });
    }

    async handleRetry() {
        this.isLoading = true;
        try {
            await refreshApex(this.wiredAnalyticsResult);
        } catch (error) {
            this.errorMessage = reduceError(error);
        } finally {
            this.isLoading = false;
        }
    }
}
