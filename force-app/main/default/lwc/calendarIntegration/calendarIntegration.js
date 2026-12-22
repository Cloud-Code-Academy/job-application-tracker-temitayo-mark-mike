import { LightningElement, api, wire } from 'lwc';
import { NavigationMixin } from 'lightning/navigation';
import { ShowToastEvent } from 'lightning/platformShowToastEvent';
import { getRecord, createRecord } from 'lightning/uiRecordApi';
import { refreshApex } from '@salesforce/apex';
import getUpcomingInterviews from '@salesforce/apex/InterviewCalendarService.getUpcomingInterviews';
import getPastInterviews from '@salesforce/apex/InterviewCalendarService.getPastInterviews';
import getConflicts from '@salesforce/apex/InterviewCalendarService.getConflicts';
import getOpenApplications from '@salesforce/apex/InterviewCalendarService.getOpenApplications';
import { relativeDay, reduceError } from 'c/jobTrackerUtils';

// Job Application fields
import COMPANY_NAME_FIELD from '@salesforce/schema/Job_Application__c.Company_Name__c';
import POSITION_TITLE_FIELD from '@salesforce/schema/Job_Application__c.Position_Title__c';
import STATUS_FIELD from '@salesforce/schema/Job_Application__c.Status__c';

// Event object and fields
import EVENT_OBJECT from '@salesforce/schema/Event';
import SUBJECT_FIELD from '@salesforce/schema/Event.Subject';
import START_DATETIME_FIELD from '@salesforce/schema/Event.StartDateTime';
import END_DATETIME_FIELD from '@salesforce/schema/Event.EndDateTime';
import DESCRIPTION_FIELD from '@salesforce/schema/Event.Description';
import LOCATION_FIELD from '@salesforce/schema/Event.Location';
import WHAT_ID_FIELD from '@salesforce/schema/Event.WhatId';

const JOB_APPLICATION_FIELDS = [
    COMPANY_NAME_FIELD,
    POSITION_TITLE_FIELD,
    STATUS_FIELD
];

export default class CalendarIntegration extends NavigationMixin(LightningElement) {
    @api recordId; // Job Application record ID
    
    // Component state
    eventSubject = '';
    startDateTime = '';
    endDateTime = '';
    description = '';
    location = '';
    interviewType = '';
    isProcessing = false;
    showSuccessMessage = false;
    validationMessages = [];
    conflictCheckResults = [];
    jobApplicationData = null;
    openApplications = [];
    selectedApplicationId = '';
    interviewsError = '';

    // Interview calendar data
    upcomingInterviews = [];
    pastInterviews = [];
    _wiredUpcoming;
    _wiredPast;
    activeCalendarTab = 'upcoming';

    // Wire upcoming interviews
    @wire(getUpcomingInterviews)
    wiredUpcoming(result) {
        this._wiredUpcoming = result;
        if (result.data) {
            this.upcomingInterviews = result.data.map(evt => this.formatInterviewEvent(evt));
        } else if (result.error) {
            this.interviewsError = reduceError(result.error, 'Could not load interviews');
        }
    }

    // Wire past interviews
    @wire(getPastInterviews)
    wiredPast(result) {
        this._wiredPast = result;
        if (result.data) {
            this.pastInterviews = result.data.map(evt => this.formatInterviewEvent(evt));
        } else if (result.error) {
            this.interviewsError = reduceError(result.error, 'Could not load interviews');
        }
    }

    @wire(getOpenApplications)
    wiredOpenApplications({ data }) {
        if (data) {
            this.openApplications = data;
        }
    }

    get showApplicationPicker() {
        return !this.recordId;
    }

    get applicationOptions() {
        return this.openApplications.map((app) => ({
            label: `${app.Company_Name__c} – ${app.Position_Title__c}`,
            value: app.Id
        }));
    }

    handleApplicationChange(event) {
        this.selectedApplicationId = event.detail.value;
        this.jobApplicationData = this.openApplications.find((app) => app.Id === this.selectedApplicationId) || null;
        this.eventSubject = this.defaultSubject;
        this.clearValidationMessages();
    }

    /** Subject for the current application and interview type, or blank with no application. */
    get defaultSubject() {
        if (!this.jobApplicationData) return '';
        const type = this.interviewTypeOptions.find((option) => option.value === this.interviewType);
        const { Position_Title__c: position, Company_Name__c: company } = this.jobApplicationData;
        return `${type ? type.label : 'Interview'} - ${position} at ${company}`;
    }

    handleOpenRelated(event) {
        this[NavigationMixin.Navigate]({
            type: 'standard__recordPage',
            attributes: { recordId: event.currentTarget.dataset.id, actionName: 'view' }
        });
    }

    get hasUpcomingInterviews() {
        return this.upcomingInterviews && this.upcomingInterviews.length > 0;
    }

    get hasPastInterviews() {
        return this.pastInterviews && this.pastInterviews.length > 0;
    }

    get showUpcomingTab() {
        return this.activeCalendarTab === 'upcoming';
    }

    get showPastTab() {
        return this.activeCalendarTab === 'past';
    }

    get upcomingTabClass() {
        return 'calendar-tab' + (this.showUpcomingTab ? ' active' : '');
    }

    get pastTabClass() {
        return 'calendar-tab' + (this.showPastTab ? ' active' : '');
    }

    get upcomingCount() {
        return this.upcomingInterviews ? this.upcomingInterviews.length : 0;
    }

    get pastCount() {
        return this.pastInterviews ? this.pastInterviews.length : 0;
    }

    handleCalendarTabClick(event) {
        this.activeCalendarTab = event.currentTarget.dataset.tab;
    }

    formatInterviewEvent(evt) {
        const start = new Date(evt.startTime);
        const end = new Date(evt.endTime);
        const now = new Date();
        const diffMs = start - now;
        const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

        let timeLabel;
        if (diffMs > 0 && diffMs < 60 * 60 * 1000) {
            timeLabel = 'Starting soon';
        } else {
            timeLabel = relativeDay(start);
        }

        const dateStr = start.toLocaleDateString('en-US', {
            weekday: 'short', month: 'short', day: 'numeric'
        });
        const timeStr = start.toLocaleTimeString('en-US', {
            hour: 'numeric', minute: '2-digit'
        });
        const endTimeStr = end.toLocaleTimeString('en-US', {
            hour: 'numeric', minute: '2-digit'
        });

        // Determine urgency class
        let urgencyClass = 'event-card';
        if (diffMs > 0 && diffDays <= 1) {
            urgencyClass += ' event-urgent';
        } else if (diffMs > 0 && diffDays <= 3) {
            urgencyClass += ' event-soon';
        }

        return {
            id: evt.id,
            subject: evt.subject,
            dateLabel: dateStr,
            timeRange: `${timeStr} – ${endTimeStr}`,
            timeLabel: timeLabel,
            location: evt.location || 'No location set',
            relatedName: evt.relatedRecordName,
            relatedId: evt.relatedRecordId,
            urgencyClass: urgencyClass
        };
    }

    // Interview type options
    interviewTypeOptions = [
        { label: 'Phone Screen', value: 'phone_screen' },
        { label: 'Video Interview', value: 'video_interview' },
        { label: 'Technical Interview', value: 'technical_interview' },
        { label: 'Panel Interview', value: 'panel_interview' },
        { label: 'Final Interview', value: 'final_interview' },
        { label: 'Informal Chat', value: 'informal_chat' }
    ];

    // Location/Platform options
    locationOptions = [
        { label: 'Zoom', value: 'Zoom' },
        { label: 'Microsoft Teams', value: 'Microsoft Teams' },
        { label: 'Google Meet', value: 'Google Meet' },
        { label: 'Phone Call', value: 'Phone Call' },
        { label: 'Company Office', value: 'Company Office' },
        { label: 'Coffee Shop', value: 'Coffee Shop' },
        { label: 'Other', value: 'Other' }
    ];

    // Wire to get Job Application data
    @wire(getRecord, { recordId: '$recordId', fields: JOB_APPLICATION_FIELDS })
    wiredJobApplication({ error, data }) {
        if (data) {
            this.jobApplicationData = {
                Company_Name__c: data.fields.Company_Name__c.value,
                Position_Title__c: data.fields.Position_Title__c.value,
                Status__c: data.fields.Status__c.value
            };
            
            if (!this.eventSubject) {
                this.eventSubject = this.defaultSubject;
            }
        } else if (error) {
            this.showToast('Error', 'Failed to load job application data', 'error');
        }
    }

    // Computed property for time suggestions
    get timeSuggestions() {
        const suggestions = [];
        const now = new Date();
        
        // Morning and afternoon slots for the next four business days
        for (let i = 1; suggestions.length < 8; i++) {
            const date = new Date(now);
            date.setDate(date.getDate() + i);
            
            // Skip weekends
            if (date.getDay() === 0 || date.getDay() === 6) {
                continue;
            }
            
            // Morning slot (10:00 AM)
            const morningStart = new Date(date);
            morningStart.setHours(10, 0, 0, 0);
            const morningEnd = new Date(morningStart);
            morningEnd.setHours(11, 0, 0, 0);
            
            // Afternoon slot (2:00 PM)
            const afternoonStart = new Date(date);
            afternoonStart.setHours(14, 0, 0, 0);
            const afternoonEnd = new Date(afternoonStart);
            afternoonEnd.setHours(15, 0, 0, 0);
            
            suggestions.push({
                id: `morning-${i}`,
                label: `${this.formatDateShort(date)} 10:00 AM`,
                startDateTime: morningStart.toISOString(),
                endDateTime: morningEnd.toISOString()
            });
            
            suggestions.push({
                id: `afternoon-${i}`,
                label: `${this.formatDateShort(date)} 2:00 PM`,
                startDateTime: afternoonStart.toISOString(),
                endDateTime: afternoonEnd.toISOString()
            });
        }
        
        return suggestions;
    }

    // Event handlers
    handleSubjectChange(event) {
        this.eventSubject = event.target.value;
        this.clearValidationMessages();
    }

    handleStartDateTimeChange(event) {
        this.startDateTime = event.target.value;
        this.autoSetEndDateTime();
        this.clearValidationMessages();
    }

    handleEndDateTimeChange(event) {
        this.endDateTime = event.target.value;
        this.clearValidationMessages();
    }

    handleDescriptionChange(event) {
        this.description = event.target.value;
    }

    handleLocationChange(event) {
        this.location = event.target.value;
    }

    handleInterviewTypeChange(event) {
        this.interviewType = event.target.value;
        this.updateSubjectWithType();
    }

    handleTimeSuggestionClick(event) {
        const startDateTime = event.currentTarget.dataset.start;
        const endDateTime = event.currentTarget.dataset.end;
        
        this.startDateTime = startDateTime;
        this.endDateTime = endDateTime;
        this.clearValidationMessages();
    }

    async handleCheckAvailability() {
        if (!this.validateAllFields()) {
            return;
        }
        this.isProcessing = true;
        try {
            if (!(await this.findConflicts())) {
                this.addValidationMessage('success', 'No scheduling conflicts found');
            }
        } catch (error) {
            this.addValidationMessage('error', reduceError(error, 'Could not check your calendar'));
        } finally {
            this.isProcessing = false;
        }
    }

    /** Loads events overlapping the chosen slot. Returns true when there are any. */
    async findConflicts() {
        const conflicts = await getConflicts({ startTime: this.startDateTime, endTime: this.endDateTime });
        this.conflictCheckResults = conflicts.map((evt) => {
            const { id, subject, dateLabel, timeRange } = this.formatInterviewEvent(evt);
            return { id, subject, timeRange: `${dateLabel}, ${timeRange}` };
        });
        if (conflicts.length > 0) {
            this.addValidationMessage('error', 'This time overlaps with something already on your calendar');
        }
        return conflicts.length > 0;
    }

    handleClearForm() {
        this.startDateTime = '';
        this.endDateTime = '';
        this.description = '';
        this.location = '';
        this.interviewType = '';
        if (!this.recordId) {
            this.selectedApplicationId = '';
            this.jobApplicationData = null;
        }
        this.eventSubject = this.defaultSubject;
        this.validationMessages = [];
        this.conflictCheckResults = [];
        this.showSuccessMessage = false;
    }

    async handleScheduleInterview() {
        if (!this.validateAllFields()) {
            return;
        }

        this.isProcessing = true;
        this.showSuccessMessage = false;

        try {
            if (await this.findConflicts()) {
                return;
            }

            // Prepare event record
            const eventRecord = {
                apiName: EVENT_OBJECT.objectApiName,
                fields: {
                    [SUBJECT_FIELD.fieldApiName]: this.eventSubject,
                    [START_DATETIME_FIELD.fieldApiName]: this.startDateTime,
                    [END_DATETIME_FIELD.fieldApiName]: this.endDateTime,
                    [DESCRIPTION_FIELD.fieldApiName]: this.buildEventDescription(),
                    [LOCATION_FIELD.fieldApiName]: this.location,
                    [WHAT_ID_FIELD.fieldApiName]: this.recordId || this.selectedApplicationId || null
                }
            };

            // Create the event
            await createRecord(eventRecord);
            
            this.handleClearForm();
            this.showSuccessMessage = true;
            this.showToast('Success', 'Interview scheduled successfully!', 'success');

            refreshApex(this._wiredUpcoming);
            refreshApex(this._wiredPast);

        } catch (error) {
            this.addValidationMessage('error', reduceError(error, 'Failed to schedule interview. Please try again.'));
        } finally {
            this.isProcessing = false;
        }
    }

    // Utility methods
    autoSetEndDateTime() {
        if (this.startDateTime) {
            const start = new Date(this.startDateTime);
            const end = new Date(start.getTime() + 60 * 60 * 1000);
            this.endDateTime = end.toISOString();
        }
    }

    updateSubjectWithType() {
        if (this.jobApplicationData) {
            this.eventSubject = this.defaultSubject;
        }
    }

    buildEventDescription() {
        let description = this.description || '';
        
        if (this.jobApplicationData) {
            description += `\n\nJob Application Details:`;
            description += `\nCompany: ${this.jobApplicationData.Company_Name__c}`;
            description += `\nPosition: ${this.jobApplicationData.Position_Title__c}`;
            description += `\nStatus: ${this.jobApplicationData.Status__c}`;
        }
        
        if (this.interviewType) {
            const typeLabel = this.interviewTypeOptions.find(opt => opt.value === this.interviewType)?.label;
            description += `\nInterview Type: ${typeLabel}`;
        }
        
        return description.trim();
    }

    validateBasicFields() {
        this.clearValidationMessages();
        let isValid = true;

        if (!this.eventSubject) {
            this.addValidationMessage('error', 'Interview subject is required');
            isValid = false;
        }

        if (!this.startDateTime) {
            this.addValidationMessage('error', 'Start date and time is required');
            isValid = false;
        }

        if (!this.endDateTime) {
            this.addValidationMessage('error', 'End date and time is required');
            isValid = false;
        }

        return isValid;
    }

    validateAllFields() {
        if (!this.validateBasicFields()) {
            return false;
        }

        let isValid = true;
        const start = new Date(this.startDateTime);
        const end = new Date(this.endDateTime);

        // Validate end time is after start time
        if (end <= start) {
            this.addValidationMessage('error', 'End time must be after start time');
            isValid = false;
        }

        // Validate not in the past
        const now = new Date();
        if (start < now) {
            this.addValidationMessage('error', 'Cannot schedule interviews in the past');
            isValid = false;
        }

        // EventValidationHandler rejects these on save, so catch them here first
        const endsAfterClose = end.getHours() > 18 || (end.getHours() === 18 && end.getMinutes() > 0);
        if (start.getHours() < 8 || start.getHours() >= 18 || endsAfterClose) {
            this.addValidationMessage('error', 'Interviews must be between 8 AM and 6 PM');
            isValid = false;
        }

        const dayOfWeek = start.getDay();
        if (dayOfWeek === 0 || dayOfWeek === 6) {
            this.addValidationMessage('error', 'Interviews cannot be scheduled on a weekend');
            isValid = false;
        }

        const minutes = (end - start) / 60000;
        if (minutes > 0 && (minutes < 15 || minutes > 480)) {
            this.addValidationMessage('error', 'Interviews must last between 15 minutes and 8 hours');
            isValid = false;
        }

        return isValid;
    }

    addValidationMessage(type, text) {
        this.validationMessages = [
            ...this.validationMessages,
            { id: text, icon: `utility:${type}`, text, cssClass: `message message-${type}` }
        ];
    }

    clearValidationMessages() {
        this.validationMessages = [];
        this.conflictCheckResults = [];
        this.showSuccessMessage = false;
    }

    formatDateShort(date) {
        return date.toLocaleDateString('en-US', { 
            weekday: 'short', 
            month: 'short', 
            day: 'numeric' 
        });
    }

    showToast(title, message, variant) {
        this.dispatchEvent(new ShowToastEvent({
            title,
            message,
            variant
        }));
    }
}