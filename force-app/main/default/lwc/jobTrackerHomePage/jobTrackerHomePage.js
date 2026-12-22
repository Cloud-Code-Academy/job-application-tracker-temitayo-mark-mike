import { LightningElement, wire } from 'lwc';
import { NavigationMixin } from 'lightning/navigation';
import { getRecord, getFieldValue } from 'lightning/uiRecordApi';
import { refreshApex } from '@salesforce/apex';
import USER_ID from '@salesforce/user/Id';
import FIRST_NAME_FIELD from '@salesforce/schema/User.FirstName';
import getApplicationAnalytics from '@salesforce/apex/ApplicationAnalyticsService.getApplicationAnalytics';
import getFollowUps from '@salesforce/apex/ApplicationAnalyticsService.getFollowUps';
import getUpcomingInterviews from '@salesforce/apex/InterviewCalendarService.getUpcomingInterviews';
import {
    badgeClass,
    daysFromToday,
    errorMessage,
    formatCurrency,
    formatPercent,
    formatTime,
    formatDate,
    reachedInterview,
    relativeDay,
    toUserTime
} from 'c/jobUtils';

const MAX_INTERVIEWS = 3;
const MAX_FOLLOW_UPS = 4;

export default class JobTrackerHomePage extends NavigationMixin(LightningElement) {
    userId = USER_ID;
    analytics;
    error;
    isRetrying = false;
    interviews = [];
    followUps = [];
    wiredAnalyticsResult;

    quickLinks = [
        { tab: 'Job_Application_Analytics', label: 'Pipeline board', icon: 'utility:kanban' },
        { tab: 'Interview_Calendar', label: 'Schedule interview', icon: 'utility:event' },
        { tab: 'Salary_Calculator', label: 'Compare offers', icon: 'utility:moneybag' }
    ];

    @wire(getRecord, { recordId: '$userId', fields: [FIRST_NAME_FIELD] })
    user;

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

    // The two "Up next" sources are extras: if one fails, the rest of the page still works.
    @wire(getUpcomingInterviews)
    wiredInterviews({ data }) {
        if (data) this.interviews = data;
    }

    @wire(getFollowUps)
    wiredFollowUps({ data }) {
        if (data) this.followUps = data;
    }

    get isLoading() {
        return this.isRetrying || (!this.analytics && !this.error);
    }

    get isReady() {
        return !this.isLoading && !this.error;
    }

    get hasApplications() {
        return this.total > 0;
    }

    get today() {
        return formatDate(new Date(), { weekday: 'long', month: 'long', day: 'numeric' });
    }

    get greeting() {
        const hour = toUserTime(new Date()).getHours();
        const partOfDay = hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening';
        const name = this.user?.data ? getFieldValue(this.user.data, FIRST_NAME_FIELD) : null;
        return name ? `Good ${partOfDay}, ${name}` : `Good ${partOfDay}`;
    }

    get total() {
        return this.analytics?.totalApplications || 0;
    }

    get stats() {
        const { activeApplications = 0, interviewRate, successRate } = this.analytics;
        const countWhere = (test) =>
            this.analytics.statusBreakdown.reduce((sum, item) => sum + (test(item.label) ? item.count : 0), 0);
        return [
            { label: 'Applications', value: this.total, note: 'Tracked in total' },
            { label: 'Active', value: activeApplications, note: `${this.total - activeApplications} closed` },
            {
                label: 'Interview rate',
                value: formatPercent(interviewRate),
                note: `${countWhere(reachedInterview)} of ${this.total} reached interviews`
            },
            {
                label: 'Success rate',
                value: formatPercent(successRate),
                note: `${countWhere((status) => status === 'Accepted')} accepted`
            }
        ];
    }

    get pipeline() {
        const longest = Math.max(...this.analytics.statusBreakdown.map((item) => item.count), 1);
        return this.analytics.statusBreakdown.map((item) => ({
            label: item.label,
            count: item.count,
            percent: formatPercent((item.count / this.total) * 100),
            style: `width: ${(item.count / longest) * 100}%`
        }));
    }

    get recentActivity() {
        return this.analytics.recentActivity.map((item) => ({
            ...item,
            when: relativeDay(item.lastModified),
            badge: badgeClass(item.status)
        }));
    }

    get salaries() {
        const { averageSalary, minSalary, maxSalary } = this.analytics;
        if (!maxSalary) return null;
        return [
            { label: 'Average', value: formatCurrency(averageSalary) },
            { label: 'Lowest', value: formatCurrency(minSalary) },
            { label: 'Highest', value: formatCurrency(maxSalary) }
        ];
    }

    /** Interviews first, then follow-ups, each soonest first. */
    get upNext() {
        const interviews = this.interviews.slice(0, MAX_INTERVIEWS).map((item) => ({
            key: item.id,
            recordId: item.relatedRecordId || item.id,
            title: item.subject,
            detail: this.interviewTime(item),
            icon: 'utility:event',
            iconLabel: 'Interview',
            when: relativeDay(item.startTime),
            badge: 'badge badge-interviewing'
        }));
        const followUps = this.followUps.slice(0, MAX_FOLLOW_UPS).map((item) => {
            const days = daysFromToday(item.Follow_Up_Date__c);
            return {
                key: item.Id,
                recordId: item.Id,
                title: `Follow up with ${item.Company_Name__c}`,
                detail: item.Position_Title__c,
                icon: 'utility:reminder',
                iconLabel: 'Follow-up',
                when: days < 0 ? 'Overdue' : relativeDay(item.Follow_Up_Date__c),
                badge: days < 0 ? 'badge badge-overdue' : 'badge'
            };
        });
        return [...interviews, ...followUps];
    }

    get hasUpNext() {
        return this.upNext.length > 0;
    }

    interviewTime({ startTime, location }) {
        const time = `${formatDate(startTime, { weekday: 'short' })} ${formatTime(startTime)}`;
        return location ? `${time} · ${location}` : time;
    }

    async handleRetry() {
        this.isRetrying = true;
        try {
            await refreshApex(this.wiredAnalyticsResult);
        } finally {
            this.isRetrying = false;
        }
    }

    handleNewApplication() {
        this.openObjectPage('new');
    }

    handleViewAll() {
        this.openObjectPage('list');
    }

    handleQuickLink(event) {
        this[NavigationMixin.Navigate]({
            type: 'standard__navItemPage',
            attributes: { apiName: event.currentTarget.dataset.tab }
        });
    }

    handleOpenRecord(event) {
        this[NavigationMixin.Navigate]({
            type: 'standard__recordPage',
            attributes: { recordId: event.currentTarget.dataset.id, actionName: 'view' }
        });
    }

    openObjectPage(actionName) {
        this[NavigationMixin.Navigate]({
            type: 'standard__objectPage',
            attributes: { objectApiName: 'Job_Application__c', actionName }
        });
    }
}
