import { LightningElement, api, wire } from 'lwc';
import { getRecord, createRecord } from 'lightning/uiRecordApi';
import { ShowToastEvent } from 'lightning/platformShowToastEvent';
import { refreshApex } from '@salesforce/apex';
import getUpcomingInterviews from '@salesforce/apex/InterviewCalendarService.getUpcomingInterviews';
import getPastInterviews from '@salesforce/apex/InterviewCalendarService.getPastInterviews';
import getConflicts from '@salesforce/apex/InterviewCalendarService.getConflicts';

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

export default class CalendarIntegration extends LightningElement {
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
            console.error('Error loading upcoming interviews:', result.error);
        }
    }

    // Wire past interviews
    @wire(getPastInterviews)
    wiredPast(result) {
        this._wiredPast = result;
        if (result.data) {
            this.pastInterviews = result.data.map(evt => this.formatInterviewEvent(evt));
        } else if (result.error) {
            console.error('Error loading past interviews:', result.error);
        }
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
        const diffHours = Math.floor(diffMs / (1000 * 60 * 60));

        let timeLabel;
        if (diffDays > 1) {
            timeLabel = `In ${diffDays} days`;
        } else if (diffDays === 1) {
            timeLabel = 'Tomorrow';
        } else if (diffHours > 0) {
            timeLabel = `In ${diffHours}h`;
        } else if (diffMs > 0) {
            timeLabel = 'Starting soon';
        } else {
            const pastDays = Math.abs(diffDays);
            timeLabel = pastDays === 0 ? 'Today' : pastDays === 1 ? 'Yesterday' : `${pastDays} days ago`;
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
            
            // Auto-populate subject if not already set
            if (!this.eventSubject && this.jobApplicationData) {
                this.eventSubject = `Interview - ${this.jobApplicationData.Position_Title__c} at ${this.jobApplicationData.Company_Name__c}`;
            }
        } else if (error) {
            this.showToast('Error', 'Failed to load job application data', 'error');
            console.error('Error loading job application:', error);
        }
    }

    // Computed property for time suggestions
    get timeSuggestions() {
        const suggestions = [];
        const now = new Date();
        
        // Generate suggestions for the next 4 business days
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
                startDateTime: this.toDateTimeValue(morningStart),
                endDateTime: this.toDateTimeValue(morningEnd)
            });
            
            suggestions.push({
                id: `afternoon-${i}`,
                label: `${this.formatDateShort(date)} 2:00 PM`,
                startDateTime: this.toDateTimeValue(afternoonStart),
                endDateTime: this.toDateTimeValue(afternoonEnd)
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
        // currentTarget is the button; target can be the icon inside it, which has no data
        this.startDateTime = event.currentTarget.dataset.start;
        this.endDateTime = event.currentTarget.dataset.end;
        this.clearValidationMessages();
    }

    async handleCheckAvailability() {
        if (!this.validateAllFields()) {
            return;
        }

        this.isProcessing = true;
        try {
            const conflicts = await getConflicts({
                startTime: this.startDateTime,
                endTime: this.endDateTime
            });
            this.conflictCheckResults = conflicts.map(conflict => ({
                id: conflict.id,
                subject: conflict.subject,
                startTime: this.formatTime(conflict.startTime),
                endTime: this.formatTime(conflict.endTime)
            }));
            if (conflicts.length > 0) {
                this.addValidationMessage('warning', 'You already have something booked at this time');
            } else {
                this.addValidationMessage('success', 'You are free at this time');
            }
        } catch (error) {
            console.error('Error checking availability:', error);
            this.addValidationMessage('error', 'Could not check your calendar. Please try again.');
        } finally {
            this.isProcessing = false;
        }
    }

    handleClearForm() {
        this.eventSubject = this.jobApplicationData ? 
            `Interview - ${this.jobApplicationData.Position_Title__c} at ${this.jobApplicationData.Company_Name__c}` : '';
        this.startDateTime = '';
        this.endDateTime = '';
        this.description = '';
        this.location = '';
        this.interviewType = '';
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
            // Prepare event record
            const eventRecord = {
                apiName: EVENT_OBJECT.objectApiName,
                fields: {
                    [SUBJECT_FIELD.fieldApiName]: this.eventSubject,
                    [START_DATETIME_FIELD.fieldApiName]: this.startDateTime,
                    [END_DATETIME_FIELD.fieldApiName]: this.endDateTime,
                    [DESCRIPTION_FIELD.fieldApiName]: this.buildEventDescription(),
                    [LOCATION_FIELD.fieldApiName]: this.location,
                    [WHAT_ID_FIELD.fieldApiName]: this.recordId
                }
            };

            // Create the event
            await createRecord(eventRecord);
            
            this.showSuccessMessage = true;
            this.showToast('Success', 'Interview scheduled successfully!', 'success');

            // Refresh interview lists
            refreshApex(this._wiredUpcoming);
            refreshApex(this._wiredPast);
            
            // Clear form after successful creation
            setTimeout(() => {
                this.handleClearForm();
            }, 3000);

        } catch (error) {
            console.error('Error creating event:', error);
            
            // Parse validation errors from the server
            if (error.body && error.body.fieldErrors) {
                this.parseServerValidationErrors(error.body.fieldErrors);
            } else if (error.body && error.body.message) {
                this.addValidationMessage('error', error.body.message);
            } else {
                this.showToast('Error', 'Failed to schedule interview. Please try again.', 'error');
            }
        } finally {
            this.isProcessing = false;
        }
    }

    // Utility methods
    autoSetEndDateTime() {
        if (this.startDateTime) {
            const start = new Date(this.startDateTime);
            const end = new Date(start.getTime() + (60 * 60 * 1000)); // Add 1 hour
            this.endDateTime = this.toDateTimeValue(end);
        }
    }

    updateSubjectWithType() {
        if (this.interviewType && this.jobApplicationData) {
            const typeLabel = this.interviewTypeOptions.find(opt => opt.value === this.interviewType)?.label;
            this.eventSubject = `${typeLabel} - ${this.jobApplicationData.Position_Title__c} at ${this.jobApplicationData.Company_Name__c}`;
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

        // EventValidationHandler rejects these on save, so stop them here too
        const endMinutes = end.getHours() * 60 + end.getMinutes();
        if (start.getHours() < 8 || endMinutes > 18 * 60 || start.toDateString() !== end.toDateString()) {
            this.addValidationMessage('error', 'Interviews must be between 8:00 AM and 6:00 PM on the same day');
            isValid = false;
        }

        const durationMinutes = (end - start) / 60000;
        if (durationMinutes > 0 && durationMinutes < 15) {
            this.addValidationMessage('error', 'Interviews must be at least 15 minutes long');
            isValid = false;
        }

        const dayOfWeek = start.getDay();
        if (dayOfWeek === 0 || dayOfWeek === 6) {
            this.addValidationMessage('error', 'Interviews cannot be scheduled on a weekend');
            isValid = false;
        }

        return isValid;
    }

    parseServerValidationErrors(fieldErrors) {
        Object.keys(fieldErrors).forEach(field => {
            fieldErrors[field].forEach(error => {
                this.addValidationMessage('error', error.message);
            });
        });
    }

    addValidationMessage(type, text) {
        const cssClass = `slds-notify slds-notify_alert slds-alert_${type}`;
        // Reassign instead of push(): without @track, changes inside an array do not re-render
        this.validationMessages = [...this.validationMessages, {
            id: `${this.validationMessages.length}-${text}`,
            type: type.charAt(0).toUpperCase() + type.slice(1),
            text,
            cssClass
        }];
    }

    clearValidationMessages() {
        this.validationMessages = [];
        this.conflictCheckResults = [];
        this.showSuccessMessage = false;
    }

    // lightning-input type="datetime" and the record API both use UTC ISO strings
    toDateTimeValue(date) {
        return date.toISOString();
    }

    formatTime(dateValue) {
        return new Date(dateValue).toLocaleTimeString('en-US', {
            hour: 'numeric',
            minute: '2-digit'
        });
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
