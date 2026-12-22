import { LightningElement, api, wire } from 'lwc';
import { createRecord, getRecord } from 'lightning/uiRecordApi';
import { ShowToastEvent } from 'lightning/platformShowToastEvent';
import { refreshApex } from '@salesforce/apex';
import getUpcomingInterviews from '@salesforce/apex/InterviewCalendarService.getUpcomingInterviews';
import getPastInterviews from '@salesforce/apex/InterviewCalendarService.getPastInterviews';
import getConflicts from '@salesforce/apex/InterviewCalendarService.getConflicts';
import getOpenApplications from '@salesforce/apex/ApplicationAnalyticsService.getOpenApplications';
import COMPANY_NAME_FIELD from '@salesforce/schema/Job_Application__c.Company_Name__c';
import POSITION_TITLE_FIELD from '@salesforce/schema/Job_Application__c.Position_Title__c';
import { daysFromToday, errorMessage, relativeDay } from 'c/trackerUtils';

const MS_PER_MINUTE = 60 * 1000;
const MAX_SLOTS = 6;
const SLOT_HOURS = [10, 14];
const toOptions = (values) => values.map((value) => ({ label: value, value }));

function formatTimes(start, end) {
    const time = { hour: 'numeric', minute: '2-digit' };
    const day = start.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
    return `${day}, ${start.toLocaleTimeString('en-US', time)} to ${end.toLocaleTimeString('en-US', time)}`;
}

export default class CalendarIntegration extends LightningElement {
    @api recordId;

    selectedApplicationId = '';
    interviewType = '';
    location = '';
    subject = '';
    startTime = '';
    endTime = '';
    notes = '';
    messages = [];
    isBusy = false;
    view = 'upcoming';

    recordApplication = null;
    openApplications = [];
    subjectWasEdited = false;

    wiredUpcoming = {};
    wiredPast = {};

    typeOptions = toOptions([
        'Phone Screen',
        'Video Interview',
        'Technical Interview',
        'Panel Interview',
        'Final Interview',
        'Informal Chat'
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
    handleUpcoming(result) {
        this.wiredUpcoming = result;
    }

    @wire(getPastInterviews)
    handlePast(result) {
        this.wiredPast = result;
    }

    @wire(getRecord, { recordId: '$recordId', fields: [COMPANY_NAME_FIELD, POSITION_TITLE_FIELD] })
    handleRecord({ data, error }) {
        if (data) {
            this.recordApplication = {
                company: data.fields.Company_Name__c.value,
                position: data.fields.Position_Title__c.value
            };
            this.suggestSubject();
        } else if (error) {
            this.toast("Couldn't load this application", errorMessage(error), 'error');
        }
    }

    @wire(getOpenApplications)
    handleOpenApplications({ data }) {
        if (data) {
            this.openApplications = data;
        }
    }

    // ---- Application ----

    get application() {
        if (this.recordId) {
            return this.recordApplication;
        }
        const record = this.openApplications.find((item) => item.Id === this.selectedApplicationId);
        return record ? { company: record.Company_Name__c, position: record.Position_Title__c } : null;
    }

    get applicationLabel() {
        return this.application ? `${this.application.position} at ${this.application.company}` : '';
    }

    get applicationOptions() {
        return this.openApplications.map((record) => ({
            label: `${record.Company_Name__c}, ${record.Position_Title__c}`,
            value: record.Id
        }));
    }

    get applicationPlaceholder() {
        return this.openApplications.length ? 'Choose an application' : 'No open applications';
    }

    suggestSubject() {
        if (!this.subjectWasEdited && this.application) {
            this.subject = `${this.interviewType || 'Interview'}: ${this.applicationLabel}`;
        }
    }

    // ---- Suggested slots ----

    get slots() {
        const booked = this.wiredUpcoming.data || [];
        const isBooked = (start, end) =>
            booked.some((event) => new Date(event.startTime) < end && new Date(event.endTime) > start);
        const slots = [];
        const day = new Date();
        while (slots.length < MAX_SLOTS) {
            day.setDate(day.getDate() + 1);
            const isWeekend = day.getDay() === 0 || day.getDay() === 6;
            for (const hour of isWeekend ? [] : SLOT_HOURS) {
                const start = new Date(day.getFullYear(), day.getMonth(), day.getDate(), hour);
                const end = new Date(start.getTime() + 60 * MS_PER_MINUTE);
                if (slots.length < MAX_SLOTS && !isBooked(start, end)) {
                    const value = start.toISOString();
                    slots.push({
                        start: value,
                        end: end.toISOString(),
                        pressed: String(value === this.startTime),
                        label: start.toLocaleString('en-US', {
                            weekday: 'short',
                            month: 'short',
                            day: 'numeric',
                            hour: 'numeric'
                        })
                    });
                }
            }
        }
        return slots;
    }

    // ---- Events list ----

    get viewOptions() {
        const count = (result) => (result.data || []).length;
        return [
            { value: 'upcoming', label: `Upcoming (${count(this.wiredUpcoming)})` },
            { value: 'past', label: `Last 30 days (${count(this.wiredPast)})` }
        ].map((option) => ({ ...option, pressed: String(option.value === this.view) }));
    }

    get currentView() {
        return this.view === 'upcoming' ? this.wiredUpcoming : this.wiredPast;
    }

    get events() {
        return (this.currentView.data || []).map((event) => {
            const start = new Date(event.startTime);
            const isSoon = this.view === 'upcoming' && daysFromToday(start) <= 1;
            return {
                id: event.id,
                subject: event.subject,
                time: formatTimes(start, new Date(event.endTime)),
                location: event.location,
                when: relativeDay(start),
                badgeClass: isSoon ? 'badge badge-soon' : 'badge'
            };
        });
    }

    get hasEvents() {
        return this.events.length > 0;
    }

    get eventsError() {
        return this.currentView.error ? errorMessage(this.currentView.error) : null;
    }

    get emptyMessage() {
        return this.view === 'upcoming'
            ? 'Nothing booked yet. Schedule an interview and it will show up here.'
            : 'No events in the last 30 days.';
    }

    // ---- Form ----

    handleApplicationChange(event) {
        this.selectedApplicationId = event.detail.value;
        this.suggestSubject();
    }

    handleTypeChange(event) {
        this.interviewType = event.detail.value;
        this.suggestSubject();
    }

    handleLocationChange(event) {
        this.location = event.detail.value;
    }

    handleSubjectChange(event) {
        this.subject = event.detail.value;
        this.subjectWasEdited = Boolean(this.subject);
    }

    handleNotesChange(event) {
        this.notes = event.detail.value;
    }

    handleStartChange(event) {
        this.startTime = event.detail.value;
        if (this.startTime) {
            this.endTime = new Date(new Date(this.startTime).getTime() + 60 * MS_PER_MINUTE).toISOString();
        }
        this.messages = [];
    }

    handleEndChange(event) {
        this.endTime = event.detail.value;
        this.messages = [];
    }

    handleSlotClick(event) {
        this.startTime = event.currentTarget.dataset.start;
        this.endTime = event.currentTarget.dataset.end;
        this.messages = [];
    }

    handleViewChange(event) {
        this.view = event.currentTarget.dataset.view;
    }

    handleClear() {
        this.selectedApplicationId = '';
        this.interviewType = '';
        this.location = '';
        this.subject = '';
        this.startTime = '';
        this.endTime = '';
        this.notes = '';
        this.messages = [];
        this.subjectWasEdited = false;
        this.suggestSubject();
    }

    /** The same rules EventValidationHandler enforces on save, checked early so people can fix them here. */
    findTimeProblems() {
        if (!this.startTime || !this.endTime) {
            return ['Choose a start and end time.'];
        }
        const start = new Date(this.startTime);
        const end = new Date(this.endTime);
        const minutes = (end - start) / MS_PER_MINUTE;
        const problems = [];

        if (minutes <= 0) {
            problems.push('The end time must be after the start time.');
        } else if (minutes < 15) {
            problems.push('Interviews must be at least 15 minutes long.');
        } else if (minutes > 480) {
            problems.push("Interviews can't be longer than 8 hours.");
        }
        if (start < new Date()) {
            problems.push('Choose a time in the future.');
        }
        if (start.getDay() === 0 || start.getDay() === 6) {
            problems.push('Choose a weekday. Weekend events are not allowed.');
        }
        if (start.getHours() < 8 || start.getHours() >= 18 || end.getHours() > 18) {
            problems.push('Choose a time between 8:00 AM and 6:00 PM.');
        }
        return problems;
    }

    /** Returns true when the chosen time is valid and free. Otherwise shows why it isn't. */
    async checkTime() {
        const problems = this.findTimeProblems();
        if (problems.length) {
            this.showMessages('error', problems);
            return false;
        }
        const conflicts = await getConflicts({ startTime: this.startTime, endTime: this.endTime });
        if (conflicts.length) {
            this.showMessages(
                'warning',
                conflicts.map(
                    (event) =>
                        `Overlaps with "${event.subject}" (${formatTimes(new Date(event.startTime), new Date(event.endTime))}).`
                )
            );
            return false;
        }
        return true;
    }

    async handleCheckAvailability() {
        await this.run(async () => {
            if (await this.checkTime()) {
                this.showMessages('success', ["You're free at that time."]);
            }
        });
    }

    async handleSchedule() {
        await this.run(async () => {
            if (!this.subject) {
                this.showMessages('error', ['Add a subject.']);
                return;
            }
            if (!(await this.checkTime())) {
                return;
            }

            const fields = {
                Subject: this.subject,
                StartDateTime: this.startTime,
                EndDateTime: this.endTime,
                Location: this.location,
                Description: [this.interviewType && `Interview type: ${this.interviewType}`, this.notes]
                    .filter(Boolean)
                    .join('\n\n')
            };
            const applicationId = this.recordId || this.selectedApplicationId;
            if (applicationId) {
                fields.WhatId = applicationId;
            }
            await createRecord({ apiName: 'Event', fields });

            this.handleClear();
            this.view = 'upcoming';
            this.showMessages('success', ['Interview scheduled.']);
            this.toast('Interview scheduled', '', 'success');
            await refreshApex(this.wiredUpcoming);
        });
    }

    async run(action) {
        this.isBusy = true;
        this.messages = [];
        try {
            await action();
        } catch (error) {
            this.showMessages('error', [errorMessage(error)]);
        } finally {
            this.isBusy = false;
        }
    }

    showMessages(type, texts) {
        this.messages = texts.map((text) => ({ text, cssClass: `message message-${type}` }));
    }

    toast(title, message, variant) {
        this.dispatchEvent(new ShowToastEvent({ title, message, variant }));
    }
}
