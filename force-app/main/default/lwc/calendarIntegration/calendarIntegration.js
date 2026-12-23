import { LightningElement, api, wire } from 'lwc';
import { getRecord, getFieldValue, createRecord } from 'lightning/uiRecordApi';
import { ShowToastEvent } from 'lightning/platformShowToastEvent';
import { NavigationMixin } from 'lightning/navigation';
import { refreshApex } from '@salesforce/apex';
import getUpcomingInterviews from '@salesforce/apex/InterviewCalendarService.getUpcomingInterviews';
import getPastInterviews from '@salesforce/apex/InterviewCalendarService.getPastInterviews';
import findConflicts from '@salesforce/apex/InterviewCalendarService.findConflicts';
import COMPANY_NAME_FIELD from '@salesforce/schema/Job_Application__c.Company_Name__c';
import POSITION_TITLE_FIELD from '@salesforce/schema/Job_Application__c.Position_Title__c';
import STATUS_FIELD from '@salesforce/schema/Job_Application__c.Status__c';
import EVENT_OBJECT from '@salesforce/schema/Event';
import SUBJECT_FIELD from '@salesforce/schema/Event.Subject';
import START_FIELD from '@salesforce/schema/Event.StartDateTime';
import END_FIELD from '@salesforce/schema/Event.EndDateTime';
import DESCRIPTION_FIELD from '@salesforce/schema/Event.Description';
import LOCATION_FIELD from '@salesforce/schema/Event.Location';
import WHAT_ID_FIELD from '@salesforce/schema/Event.WhatId';
import {
    badgeClass,
    daysFromToday,
    errorMessage,
    formatDate,
    formatTime,
    fromUserTime,
    relativeDay,
    toUserTime
} from 'c/jobUtils';

const HOUR_MS = 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;
// These limits match EventValidationHandler.cls, which rejects anything outside them
const OPENING_HOUR = 8;
const CLOSING_HOUR = 18;
const MIN_MINUTES = 15;
const MAX_MINUTES = 8 * 60;

const SUGGESTION_DAYS = 4;
const SUGGESTION_HOURS = [10, 14];

const timeRange = (start, end) => `${formatTime(start)} – ${formatTime(end)}`;
const isWeekend = (date) => date.getDay() === 0 || date.getDay() === 6;

export default class CalendarIntegration extends NavigationMixin(LightningElement) {
    @api recordId;

    selectedApplicationId;
    application;

    subject = '';
    startTime = '';
    endTime = '';
    interviewType = '';
    location = '';
    notes = '';

    errors = [];
    conflicts = [];
    isSlotFree = false;
    isSaving = false;
    availabilityRequest = 0;

    upcoming;
    past;
    listError;
    activeTab = 'upcoming';
    wiredUpcomingResult;

    interviewTypeOptions = [
        'Phone Screen',
        'Video Interview',
        'Technical Interview',
        'Panel Interview',
        'Final Interview',
        'Informal Chat'
    ].map((label) => ({ label, value: label }));

    locationOptions = ['Zoom', 'Microsoft Teams', 'Google Meet', 'Phone Call', 'Company Office', 'Coffee Shop', 'Other'].map(
        (label) => ({ label, value: label })
    );

    // Application names are auto-numbers, so the picker searches and shows the company instead
    pickerDisplay = { primaryField: 'Company_Name__c', additionalFields: ['Position_Title__c'] };
    pickerMatching = {
        primaryField: { fieldPath: 'Company_Name__c' },
        additionalFields: [{ fieldPath: 'Position_Title__c' }]
    };

    @wire(getUpcomingInterviews)
    wiredUpcoming(result) {
        this.wiredUpcomingResult = result;
        if (result.data) {
            this.upcoming = result.data;
            this.listError = undefined;
        } else if (result.error) {
            this.listError = errorMessage(result.error, 'Your interviews could not be loaded.');
        }
    }

    @wire(getPastInterviews)
    wiredPast({ data }) {
        if (data) this.past = data;
    }

    @wire(getRecord, { recordId: '$applicationId', fields: [COMPANY_NAME_FIELD, POSITION_TITLE_FIELD, STATUS_FIELD] })
    wiredApplication({ data, error }) {
        if (data) {
            const status = getFieldValue(data, STATUS_FIELD);
            this.application = {
                company: getFieldValue(data, COMPANY_NAME_FIELD),
                position: getFieldValue(data, POSITION_TITLE_FIELD),
                status,
                badge: badgeClass(status)
            };
            this.suggestSubject();
        } else if (error) {
            this.toast("Couldn't load the application", errorMessage(error), 'error');
        }
    }

    get applicationId() {
        return this.recordId || this.selectedApplicationId;
    }

    get showPicker() {
        return !this.recordId;
    }

    get hasErrors() {
        return this.errors.length > 0;
    }

    get hasConflicts() {
        return this.conflicts.length > 0;
    }

    get isUpcomingTab() {
        return this.activeTab === 'upcoming';
    }

    get tabs() {
        return [
            { name: 'upcoming', label: 'Upcoming', count: this.upcoming?.length || 0 },
            { name: 'past', label: 'Past 30 days', count: this.past?.length || 0 }
        ].map((tab) => {
            const selected = tab.name === this.activeTab;
            return { ...tab, pressed: String(selected), className: selected ? 'tab tab-active' : 'tab' };
        });
    }

    get interviews() {
        return (this.isUpcomingTab ? this.upcoming : this.past || [])?.map((item) => ({
            id: item.id,
            subject: item.subject,
            detail: [formatDate(item.startTime, { weekday: 'short', month: 'short', day: 'numeric' }), timeRange(item.startTime, item.endTime), item.location]
                .filter(Boolean)
                .join(' · '),
            when: relativeDay(item.startTime),
            badge: this.isUpcomingTab && daysFromToday(item.startTime) <= 1 ? 'badge badge-interviewing' : 'badge'
        }));
    }

    get hasInterviews() {
        return this.interviews?.length > 0;
    }

    get isListLoading() {
        return !this.upcoming && !this.listError;
    }

    get emptyMessage() {
        return this.isUpcomingTab ? 'No interviews scheduled.' : 'No interviews in the last 30 days.';
    }

    /** One-hour slots on the next few weekdays, leaving out times already taken by an interview. */
    get suggestions() {
        const taken = (this.upcoming || []).map((item) => [new Date(item.startTime), new Date(item.endTime)]);
        const suggestions = [];
        const day = toUserTime(new Date());
        for (let weekdays = 0; weekdays < SUGGESTION_DAYS; ) {
            day.setDate(day.getDate() + 1);
            if (!isWeekend(day)) {
                weekdays += 1;
                SUGGESTION_HOURS.forEach((hour) => {
                    const start = new Date(
                        fromUserTime(new Date(day.getFullYear(), day.getMonth(), day.getDate(), hour))
                    );
                    const end = new Date(start.getTime() + HOUR_MS);
                    if (!taken.some(([takenStart, takenEnd]) => start < takenEnd && end > takenStart)) {
                        const date = formatDate(start.toISOString(), { weekday: 'short', month: 'short', day: 'numeric' });
                        suggestions.push({ start: start.toISOString(), label: `${date}, ${formatTime(start)}` });
                    }
                });
            }
        }
        return suggestions;
    }

    // ----- Form -----

    handleApplicationChange(event) {
        this.selectedApplicationId = event.detail.recordId || undefined;
        if (!this.selectedApplicationId) this.application = undefined;
    }

    handleSubjectChange(event) {
        this.subject = event.detail.value;
    }

    handleTypeChange(event) {
        this.interviewType = event.detail.value;
        this.suggestSubject();
    }

    handleLocationChange(event) {
        this.location = event.detail.value;
    }

    handleNotesChange(event) {
        this.notes = event.detail.value;
    }

    handleStartChange(event) {
        this.setStart(event.detail.value);
    }

    handleEndChange(event) {
        this.endTime = event.detail.value;
        this.checkAvailability();
    }

    handleSuggestionClick(event) {
        this.setStart(event.currentTarget.dataset.start);
    }

    setStart(value) {
        this.startTime = value || '';
        this.endTime = value ? new Date(new Date(value).getTime() + HOUR_MS).toISOString() : '';
        this.checkAvailability();
    }

    suggestSubject() {
        if (this.application) {
            const { position, company } = this.application;
            this.subject = `${this.interviewType || 'Interview'} - ${position} at ${company}`;
        }
    }

    /** Problems with the chosen time that the server would reject. */
    timeProblems() {
        const start = toUserTime(this.startTime);
        const end = toUserTime(this.endTime);
        const minutes = (end - start) / MINUTE_MS;
        if (minutes <= 0) return ['End time must be after the start time.'];

        const problems = [];
        if (new Date(this.startTime) < new Date()) problems.push('Choose a time in the future.');
        if (isWeekend(start)) problems.push('Interviews can only be scheduled Monday to Friday.');
        const closing = new Date(start.getFullYear(), start.getMonth(), start.getDate(), CLOSING_HOUR);
        if (start.getHours() < OPENING_HOUR || start >= closing || end > closing) {
            problems.push('Interviews must be between 8:00 AM and 6:00 PM.');
        }
        if (minutes < MIN_MINUTES) problems.push('Interviews must last at least 15 minutes.');
        if (minutes > MAX_MINUTES) problems.push('Interviews can last up to 8 hours.');
        return problems;
    }

    async checkAvailability() {
        // Only the latest check may update the page if the time changes while one is running
        this.availabilityRequest += 1;
        const request = this.availabilityRequest;
        this.conflicts = [];
        this.isSlotFree = false;
        this.errors = [];
        if (!this.startTime || !this.endTime) return;

        this.errors = this.timeProblems();
        if (this.hasErrors) return;

        try {
            const events = await findConflicts({ startTime: this.startTime, endTime: this.endTime });
            if (request !== this.availabilityRequest) return;
            this.conflicts = events.map((item) => ({
                id: item.id,
                text: `${item.subject}, ${timeRange(item.startTime, item.endTime)}`
            }));
            this.isSlotFree = events.length === 0;
        } catch (error) {
            if (request === this.availabilityRequest) {
                this.errors = [errorMessage(error, 'Your calendar could not be checked.')];
            }
        }
    }

    async handleSchedule() {
        const missing = [];
        if (!this.subject?.trim()) missing.push('Enter a subject.');
        if (!this.startTime || !this.endTime) missing.push('Choose a start and end time.');
        this.errors = missing.length ? missing : this.timeProblems();
        if (this.hasErrors) return;

        this.isSaving = true;
        try {
            const fields = {
                [SUBJECT_FIELD.fieldApiName]: this.subject.trim(),
                [START_FIELD.fieldApiName]: this.startTime,
                [END_FIELD.fieldApiName]: this.endTime,
                [DESCRIPTION_FIELD.fieldApiName]: this.notes,
                [LOCATION_FIELD.fieldApiName]: this.location
            };
            if (this.applicationId) fields[WHAT_ID_FIELD.fieldApiName] = this.applicationId;
            await createRecord({ apiName: EVENT_OBJECT.objectApiName, fields });
        } catch (error) {
            this.errors = [errorMessage(error, 'The interview could not be scheduled.')];
            return;
        } finally {
            this.isSaving = false;
        }

        this.toast('Interview scheduled', this.subject, 'success');
        this.handleClear();
        this.activeTab = 'upcoming';
        refreshApex(this.wiredUpcomingResult);
    }

    handleClear() {
        this.subject = '';
        this.interviewType = '';
        this.location = '';
        this.notes = '';
        this.setStart('');
        if (this.showPicker) {
            this.selectedApplicationId = undefined;
            this.application = undefined;
            this.template.querySelector('lightning-record-picker')?.clearSelection?.();
        }
        this.suggestSubject();
    }

    // ----- Interview list -----

    handleTabClick(event) {
        this.activeTab = event.currentTarget.dataset.tab;
    }

    handleRetry() {
        return refreshApex(this.wiredUpcomingResult);
    }

    handleOpenEvent(event) {
        this[NavigationMixin.Navigate]({
            type: 'standard__recordPage',
            attributes: { recordId: event.currentTarget.dataset.id, objectApiName: 'Event', actionName: 'view' }
        });
    }

    toast(title, message, variant) {
        this.dispatchEvent(new ShowToastEvent({ title, message, variant }));
    }
}
