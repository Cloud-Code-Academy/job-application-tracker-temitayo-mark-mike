import { LightningElement, wire } from 'lwc';
import { NavigationMixin } from 'lightning/navigation';
import { updateRecord } from 'lightning/uiRecordApi';
import { ShowToastEvent } from 'lightning/platformShowToastEvent';
import { refreshApex } from '@salesforce/apex';
import getApplicationAnalytics from '@salesforce/apex/ApplicationAnalyticsService.getApplicationAnalytics';
import getUpcomingFollowUps from '@salesforce/apex/ApplicationAnalyticsService.getUpcomingFollowUps';
import getUpcomingInterviews from '@salesforce/apex/InterviewCalendarService.getUpcomingInterviews';
import {
    daysFromToday,
    errorMessage,
    formatCurrency,
    formatPercent,
    parseDay,
    relativeDay,
    statusClass,
    toDayValue
} from 'c/trackerUtils';

const FOLLOW_UP_DAYS = 7;
const MAX_INTERVIEWS = 4;

export default class JobTrackerHomePage extends NavigationMixin(LightningElement) {
    followUpDays = FOLLOW_UP_DAYS;
    now = new Date();
    isRetrying = false;
    isSaving = false;

    wiredAnalytics = {};
    wiredFollowUps = {};
    wiredInterviews = {};
    refreshed = new Set();

    shortcuts = [
        { label: 'Analytics and board', tab: 'Job_Application_Analytics' },
        { label: 'Salary calculator', tab: 'Salary_Calculator' },
        { label: 'Interview calendar', tab: 'Interview_Calendar' }
    ];

    @wire(getApplicationAnalytics)
    handleAnalytics(result) {
        this.receive('wiredAnalytics', result);
    }

    @wire(getUpcomingFollowUps, { daysAhead: '$followUpDays' })
    handleFollowUps(result) {
        this.receive('wiredFollowUps', result);
    }

    @wire(getUpcomingInterviews)
    handleInterviews(result) {
        this.receive('wiredInterviews', result);
    }

    /** Shows cached data straight away, then refreshes once to pick up changes made on other pages. */
    receive(name, result) {
        this[name] = result;
        if (result.data && !this.refreshed.has(name)) {
            this.refreshed.add(name);
            refreshApex(result);
        }
    }

    get today() {
        return this.now.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
    }

    get greeting() {
        const hour = this.now.getHours();
        if (hour < 12) return 'Good morning';
        return hour < 17 ? 'Good afternoon' : 'Good evening';
    }

    get isLoading() {
        return this.isRetrying || (!this.wiredAnalytics.data && !this.wiredAnalytics.error);
    }

    get loadError() {
        return this.wiredAnalytics.error ? errorMessage(this.wiredAnalytics.error) : null;
    }

    get analytics() {
        return this.wiredAnalytics.data || {};
    }

    get isEmpty() {
        return !this.analytics.totalApplications;
    }

    get summary() {
        const overdue = this.followUps.filter((item) => item.isOverdue).length;
        const dueToday = this.followUps.filter((item) => item.isToday).length;
        const parts = [];
        if (overdue) {
            parts.push(`${overdue} overdue follow-up${overdue === 1 ? '' : 's'}`);
        }
        if (dueToday) {
            parts.push(`${dueToday} due today`);
        }
        const next = this.interviews[0];
        if (next) {
            parts.push(`next on your calendar: ${next.when.toLowerCase()} at ${next.time}`);
        }
        if (!parts.length) {
            return 'Here is where your job search stands.';
        }
        const text = parts.join(', ');
        return `${text.charAt(0).toUpperCase()}${text.slice(1)}`;
    }

    get stats() {
        const data = this.analytics;
        const submitted = data.submittedApplications || 0;
        const ofSubmitted = submitted ? `of ${submitted} submitted` : 'Nothing submitted yet';
        return [
            { label: 'Active applications', value: data.activeApplications || 0, note: `of ${data.totalApplications} total` },
            { label: 'Interview rate', value: formatPercent(data.interviewRate), note: ofSubmitted },
            { label: 'Offers accepted', value: formatPercent(data.successRate), note: ofSubmitted },
            {
                label: 'Average salary',
                value: data.averageSalary ? formatCurrency(data.averageSalary) : 'None yet',
                note: data.maxSalary ? `Highest listed ${formatCurrency(data.maxSalary)}` : 'Add a salary to compare'
            }
        ];
    }

    get statusBars() {
        const breakdown = this.analytics.statusBreakdown || [];
        const largest = Math.max(1, ...breakdown.map((item) => item.count));
        return breakdown.map((item) => ({ ...item, style: `width: ${(item.count / largest) * 100}%` }));
    }

    get recentActivity() {
        return (this.analytics.recentActivity || []).map((item) => ({
            ...item,
            detail: `${item.subtitle}, updated ${relativeDay(new Date(item.lastModified)).toLowerCase()}`,
            badgeClass: statusClass(item.status)
        }));
    }

    get followUps() {
        return (this.wiredFollowUps.data || []).map((record) => {
            const day = parseDay(record.Follow_Up_Date__c);
            const days = daysFromToday(day);
            let badgeClass = 'badge';
            if (days < 0) {
                badgeClass = 'badge badge-overdue';
            } else if (days === 0) {
                badgeClass = 'badge badge-soon';
            }
            return {
                id: record.Id,
                company: record.Company_Name__c,
                detail: record.Next_Steps__c || record.Position_Title__c,
                isOverdue: days < 0,
                isToday: days === 0,
                when: days < 0 ? `${-days} day${days === -1 ? '' : 's'} overdue` : relativeDay(day),
                badgeClass,
                snoozeTitle: `Move the ${record.Company_Name__c} follow-up to a week from today`,
                doneTitle: `Mark the ${record.Company_Name__c} follow-up as done`
            };
        });
    }

    get hasFollowUps() {
        return this.followUps.length > 0;
    }

    get followUpError() {
        return this.wiredFollowUps.error ? errorMessage(this.wiredFollowUps.error) : null;
    }

    get interviews() {
        return (this.wiredInterviews.data || []).slice(0, MAX_INTERVIEWS).map((event) => {
            const start = new Date(event.startTime);
            const time = start.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
            const date = start.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
            return {
                id: event.id,
                subject: event.subject,
                time,
                detail: [`${date}, ${time}`, event.location].filter(Boolean).join(' • '),
                when: relativeDay(start),
                badgeClass: daysFromToday(start) <= 1 ? 'badge badge-soon' : 'badge'
            };
        });
    }

    get hasInterviews() {
        return this.interviews.length > 0;
    }

    get interviewError() {
        return this.wiredInterviews.error ? errorMessage(this.wiredInterviews.error) : null;
    }

    refreshAll() {
        return Promise.all(
            [this.wiredAnalytics, this.wiredFollowUps, this.wiredInterviews]
                .filter((result) => result.data || result.error)
                .map((result) => refreshApex(result))
        );
    }

    async handleRetry() {
        this.isRetrying = true;
        try {
            await this.refreshAll();
        } catch (error) {
            // The wire result carries the error, and the error panel shows it
        } finally {
            this.isRetrying = false;
        }
    }

    async handleFollowUpAction(event) {
        const { id, action } = event.currentTarget.dataset;
        const isDone = action === 'done';
        const nextWeek = new Date();
        nextWeek.setDate(nextWeek.getDate() + 7);

        this.isSaving = true;
        try {
            await updateRecord({ fields: { Id: id, Follow_Up_Date__c: isDone ? null : toDayValue(nextWeek) } });
            this.toast(isDone ? 'Follow-up done' : 'Follow-up moved to next week', '', 'success');
            await this.refreshAll();
        } catch (error) {
            this.toast("Couldn't update the follow-up", errorMessage(error), 'error');
        } finally {
            this.isSaving = false;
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

    handleShortcut(event) {
        this[NavigationMixin.Navigate]({
            type: 'standard__navItemPage',
            attributes: { apiName: event.currentTarget.dataset.tab }
        });
    }

    handleNewApplication() {
        this.openObjectPage('new');
    }

    handleViewAll() {
        this.openObjectPage('list');
    }

    openObjectPage(actionName) {
        this[NavigationMixin.Navigate]({
            type: 'standard__objectPage',
            attributes: { objectApiName: 'Job_Application__c', actionName }
        });
    }

    toast(title, message, variant) {
        this.dispatchEvent(new ShowToastEvent({ title, message, variant }));
    }
}
