import { LightningElement, api, wire } from 'lwc';
import { createRecord, getRecord } from 'lightning/uiRecordApi';
import { NavigationMixin } from 'lightning/navigation';
import { ShowToastEvent } from 'lightning/platformShowToastEvent';
import { refreshApex } from '@salesforce/apex';
import getUpcomingInterviews from '@salesforce/apex/InterviewCalendarService.getUpcomingInterviews';
import getPastInterviews from '@salesforce/apex/InterviewCalendarService.getPastInterviews';
import getOpenApplications from '@salesforce/apex/InterviewCalendarService.getOpenApplications';
import findConflicts from '@salesforce/apex/InterviewCalendarService.findConflicts';
import { daysFromToday, formatDate, reduceError, relativeDay } from 'c/trackerUtils';

import COMPANY_NAME_FIELD from '@salesforce/schema/Job_Application__c.Company_Name__c';
import POSITION_TITLE_FIELD from '@salesforce/schema/Job_Application__c.Position_Title__c';

const HOUR_MS = 3600000;
const SUGGESTED_HOURS = [10, 14];
const SUGGESTED_DAYS = 3;
const timeOf = (value) => new Date(value).getTime();
const toOptions = (labels) => labels.map((label) => ({ label, value: label }));

export default class CalendarIntegration extends NavigationMixin(LightningElement) {
    @api recordId;

    // Start and end are kept as ISO timestamps, the format lightning-input reads and returns.
    // A value without an offset would be read as UTC and shown hours away from what was picked.
    timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;

    applicationId;
    eventSubject = '';
    startDateTime = '';
    endDateTime = '';
    description = '';
    location = '';
    interviewType = '';

    isProcessing = false;
    messages = [];
    conflicts = [];
    recordApplication;
    openApplications = [];
    upcomingInterviews = [];
    pastInterviews = [];
    calendarError;
    activeTab = 'upcoming';
    subjectEdited = false;
    wiredUpcomingResult;

    interviewTypeOptions = toOptions([
        'Phone Screen',
        'Video Interview',
        'Technical Interview',
        'Panel Interview',
        'Final Interview',
        'Informal Interview'
    ]);
    locationOptions = toOptions([
        'Zoom',
        'Microsoft Teams',
        'Google Meet',
        'Phone Call',
        'Company Office',
        'Coffee Shop',
        'Other'
    ]);

    @wire(getUpcomingInterviews)
    wiredUpcoming(result) {
        this.wiredUpcomingResult = result;
        if (result.data) {
            this.upcomingInterviews = result.data.map((event) => this.toInterview(event));
            this.calendarError = undefined;
        } else if (result.error) {
            this.calendarError = `Your interviews could not be loaded. ${reduceError(result.error)}`;
        }
    }

    @wire(getPastInterviews)
    wiredPast({ data }) {
        this.pastInterviews = (data || []).map((event) => this.toInterview(event));
    }

    @wire(getOpenApplications)
    wiredApplications({ data }) {
        this.openApplications = data || [];
    }

    @wire(getRecord, { recordId: '$recordId', fields: [COMPANY_NAME_FIELD, POSITION_TITLE_FIELD] })
    wiredRecord({ data, error }) {
        if (data) {
            this.recordApplication = {
                company: data.fields[COMPANY_NAME_FIELD.fieldApiName].value,
                position: data.fields[POSITION_TITLE_FIELD.fieldApiName].value
            };
            this.suggestSubject();
        } else if (error) {
            this.showToast('Application could not be loaded', reduceError(error), 'error');
        }
    }

    get showApplicationPicker() {
        return !this.recordId;
    }

    get headerText() {
        return this.recordApplication
            ? `${this.recordApplication.position} at ${this.recordApplication.company}`
            : 'Schedule interviews and see what is coming up';
    }

    get applicationOptions() {
        return this.openApplications.map((app) => ({
            label: `${app.Company_Name__c}: ${app.Position_Title__c}`,
            value: app.Id
        }));
    }

    get selectedApplication() {
        if (this.recordApplication) return this.recordApplication;
        const app = this.openApplications.find((item) => item.Id === this.applicationId);
        return app && { company: app.Company_Name__c, position: app.Position_Title__c };
    }

    /** 10 AM and 2 PM on the next business days. */
    get timeSuggestions() {
        const slots = [];
        const day = new Date();
        for (let businessDays = 0; businessDays < SUGGESTED_DAYS; ) {
            day.setDate(day.getDate() + 1);
            if (day.getDay() !== 0 && day.getDay() !== 6) {
                businessDays += 1;
                SUGGESTED_HOURS.forEach((hour) => {
                    const start = new Date(day.getFullYear(), day.getMonth(), day.getDate(), hour);
                    const value = start.toISOString();
                    const isSelected = timeOf(value) === timeOf(this.startDateTime);
                    slots.push({
                        start: value,
                        isSelected: String(isSelected),
                        cssClass: `chip${isSelected ? ' chip-selected' : ''}`,
                        label: `${formatDate(value, { weekday: 'short', month: 'short', day: 'numeric' })}, ${hour > 12 ? hour - 12 : hour} ${hour < 12 ? 'AM' : 'PM'}`
                    });
                });
            }
        }
        return slots;
    }

    get tabs() {
        return [
            { name: 'upcoming', label: `Upcoming (${this.upcomingInterviews.length})` },
            { name: 'past', label: `Last 30 days (${this.pastInterviews.length})` }
        ].map((tab) => ({ ...tab, selected: String(tab.name === this.activeTab) }));
    }

    get visibleInterviews() {
        return this.activeTab === 'upcoming' ? this.upcomingInterviews : this.pastInterviews;
    }

    get emptyTitle() {
        return this.activeTab === 'upcoming' ? 'No interviews scheduled' : 'No interviews in the last 30 days';
    }

    toInterview(event) {
        const days = daysFromToday(event.startTime);
        const time = (value) =>
            new Date(value).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
        return {
            id: event.id,
            subject: event.subject,
            location: event.location || 'No location set',
            dateLabel: formatDate(event.startTime, { weekday: 'short', month: 'short', day: 'numeric' }),
            timeRange: `${time(event.startTime)} to ${time(event.endTime)}`,
            when: relativeDay(event.startTime),
            whenClass: `row-meta${days === 0 || days === 1 ? ' is-soon' : ''}`
        };
    }

    handleTabClick(event) {
        this.activeTab = event.currentTarget.dataset.tab;
    }

    handleFieldChange(event) {
        this[event.target.name] = event.detail.value;
    }

    handleApplicationChange(event) {
        this.applicationId = event.detail.value;
        this.suggestSubject();
    }

    handleInterviewTypeChange(event) {
        this.interviewType = event.detail.value;
        this.suggestSubject();
    }

    handleSubjectChange(event) {
        this.eventSubject = event.detail.value;
        this.subjectEdited = Boolean(this.eventSubject);
    }

    handleStartDateTimeChange(event) {
        this.setStart(event.detail.value);
    }

    handleEndDateTimeChange(event) {
        this.endDateTime = event.detail.value;
        this.clearResults();
    }

    handleTimeSuggestionClick(event) {
        this.setStart(event.currentTarget.dataset.start);
    }

    handleClearForm() {
        this.applicationId = undefined;
        this.startDateTime = '';
        this.endDateTime = '';
        this.description = '';
        this.location = '';
        this.interviewType = '';
        this.eventSubject = '';
        this.subjectEdited = false;
        this.clearResults();
        this.suggestSubject();
    }

    async handleCheckAvailability() {
        if (!this.validate({ timesOnly: true })) return;
        this.isProcessing = true;
        try {
            if (await this.isTimeFree()) {
                this.addMessage('success', 'You are free at this time.');
            }
        } catch (error) {
            this.addMessage('error', reduceError(error));
        } finally {
            this.isProcessing = false;
        }
    }

    async handleScheduleInterview() {
        if (!this.validate()) return;
        this.isProcessing = true;
        try {
            if (!(await this.isTimeFree())) return;
            const fields = {
                WhatId: this.recordId || this.applicationId,
                Subject: this.eventSubject,
                StartDateTime: this.startDateTime,
                EndDateTime: this.endDateTime,
                Description: this.description,
                Location: this.location
            };
            await createRecord({ apiName: 'Event', fields });
            this.showToast('Interview scheduled', `Added to your calendar for ${relativeDay(fields.StartDateTime).toLowerCase()}.`, 'success');
            this.handleClearForm();
            this.activeTab = 'upcoming';
            await refreshApex(this.wiredUpcomingResult);
        } catch (error) {
            this.addMessage('error', reduceError(error));
        } finally {
            this.isProcessing = false;
        }
    }

    handleOpenEvent(event) {
        this[NavigationMixin.Navigate]({
            type: 'standard__recordPage',
            attributes: { recordId: event.currentTarget.dataset.id, objectApiName: 'Event', actionName: 'view' }
        });
    }

    setStart(value) {
        this.startDateTime = value;
        this.endDateTime = value ? new Date(timeOf(value) + HOUR_MS).toISOString() : '';
        this.clearResults();
    }

    /** Fills the subject in until the user writes their own. */
    suggestSubject() {
        const app = this.selectedApplication;
        if (this.subjectEdited || !app) return;
        this.eventSubject = `${this.interviewType || 'Interview'} - ${app.position} at ${app.company}`;
    }

    async isTimeFree() {
        const events = await findConflicts({
            startTime: this.startDateTime,
            endTime: this.endDateTime
        });
        this.conflicts = events.map((event) => this.toInterview(event));
        return this.conflicts.length === 0;
    }

    /** Same limits as EventValidationHandler, checked before the round trip. */
    validate({ timesOnly = false } = {}) {
        this.clearResults();
        if (!timesOnly && !this.recordId && !this.applicationId) {
            this.addMessage('error', 'Choose the job application this interview is for.');
        }
        if (!timesOnly && !this.eventSubject) {
            this.addMessage('error', 'Enter a subject.');
        }
        if (!this.startDateTime || !this.endDateTime) {
            this.addMessage('error', 'Choose a start and end time.');
            return false;
        }
        const start = new Date(this.startDateTime);
        const end = new Date(this.endDateTime);
        const minutes = (end - start) / 60000;
        if (start < new Date()) {
            this.addMessage('error', 'Choose a time in the future.');
        }
        if (minutes < 15 || minutes > 480) {
            this.addMessage('error', 'An interview must last between 15 minutes and 8 hours.');
        }
        if (start.getDay() === 0 || start.getDay() === 6) {
            this.addMessage('error', 'Interviews can only be scheduled Monday to Friday.');
        }
        if (start.getHours() < 8 || end.getHours() > 18 || start.getHours() >= 18) {
            this.addMessage('error', 'Interviews must be between 8 AM and 6 PM.');
        }
        return this.messages.length === 0;
    }

    addMessage(tone, text) {
        this.messages = [...this.messages, { text, cssClass: `notice notice-${tone}` }];
    }

    clearResults() {
        this.messages = [];
        this.conflicts = [];
    }

    showToast(title, message, variant) {
        this.dispatchEvent(new ShowToastEvent({ title, message, variant }));
    }
}
