import { LightningElement, api, wire } from 'lwc';
import { ShowToastEvent } from 'lightning/platformShowToastEvent';
import { getPicklistValues } from 'lightning/uiObjectInfoApi';
import { getObjectInfo } from 'lightning/uiObjectInfoApi';
import createInterviewFeedback from '@salesforce/apex/InterviewFeedbackService.createInterviewFeedback';
import getJobApplications from '@salesforce/apex/InterviewFeedbackService.getJobApplicationsForUser';
import uploadFeedbackAttachment from '@salesforce/apex/InterviewFeedbackService.uploadFeedbackAttachment';
import { reduceError } from 'c/trackerUtils';
import INTERVIEW_FEEDBACK_OBJECT from '@salesforce/schema/Interview_Feedback__c';
import INTERVIEW_TYPE_FIELD from '@salesforce/schema/Interview_Feedback__c.Interview_Type__c';

export default class MobileFeedbackCapture extends LightningElement {
    // Public Properties
    @api jobApplicationId;
    @api interviewType = '';
    // App Builder turns these on by default (see the meta file); LWC booleans must default to false
    @api enableOfflineMode;
    @api enableVoiceMemos;
    @api enablePhotoAttachments;
    @api enableLocationCapture = false;
    @api maxPhotos = 5;
    @api maxVoiceMemoLength = 300;

    // Tracked Properties
    currentStep = 'basic';
    feedbackData = {
        jobApplicationId: '',
        interviewType: '',
        interviewDate: '',
        overallRating: 3,
        quickNotes: '',
        strengths: '',
        improvements: '',
        additionalComments: ''
    };
    competencyRatings = [];
    attachedPhotos = [];
    locationData = {};
    selectedJobApplicationId = '';
    isLoading = false;
    isSubmitting = false;
    isRecording = false;
    isCapturingLocation = false;
    hasVoiceMemo = false;
    hasLocation = false;
    isOffline = false;
    showToast = false;
    toastMessage = '';
    toastVariant = 'info';
    recordingTime = '00:00';
    voiceMemoLength = 0;
    audioProgressStyle = 'width: 0%';
    loadingMessage = 'Saving feedback...';

    // Private Properties
    jobApplicationOptions = [];
    interviewTypeOptions = [];
    quickFeedbackOptions = [
        { label: 'Strong Technical Skills', value: 'technical_strong', selected: 'neutral' },
        { label: 'Good Communication', value: 'communication_good', selected: 'neutral' },
        { label: 'Problem Solving', value: 'problem_solving', selected: 'neutral' },
        { label: 'Cultural Fit', value: 'cultural_fit', selected: 'neutral' },
        { label: 'Leadership Potential', value: 'leadership', selected: 'neutral' },
        { label: 'Needs Improvement', value: 'needs_improvement', selected: 'neutral' }
    ];
    
    mediaRecorder;
    audioChunks = [];
    recordingInterval;
    recordingStartTime;
    voiceBlob;
    audioElement;
    offlineStorage = [];
    geolocationWatchId;
    
    steps = ['basic', 'ratings', 'media', 'review'];
    stepIndex = 0;

    // Wire Methods
    @wire(getObjectInfo, { objectApiName: INTERVIEW_FEEDBACK_OBJECT })
    objectInfo;

    @wire(getPicklistValues, {
        recordTypeId: '$objectInfo.data.defaultRecordTypeId',
        fieldApiName: INTERVIEW_TYPE_FIELD
    })
    wiredInterviewTypes({ error, data }) {
        if (data) {
            this.interviewTypeOptions = data.values.map(item => ({
                label: item.label,
                value: item.value
            }));
        } else if (error) {
            console.error('Error loading interview types:', error);
        }
    }

    @wire(getJobApplications)
    wiredJobApplications({ error, data }) {
        if (data) {
            this.jobApplicationOptions = data.map(app => ({
                label: `${app.Position_Title__c} - ${app.Company_Name__c}`,
                value: app.Id
            }));
            
            // Pre-select if jobApplicationId is provided
            if (this.jobApplicationId) {
                this.selectedJobApplicationId = this.jobApplicationId;
                this.updateFeedback({ jobApplicationId: this.jobApplicationId });
            }
        } else if (error) {
            console.error('Error loading job applications:', error);
        }
    }

    // Lifecycle Methods
    connectedCallback() {
        this.initializeComponent();
        this.setupOfflineDetection();
        this.loadOfflineData();
        this.initializeCompetencyRatings();
        
        // Pre-fill interview type if provided
        if (this.interviewType) {
            this.updateFeedback({ interviewType: this.interviewType });
        }
        
        // Set default interview date to now
        this.updateFeedback({ interviewDate: new Date().toISOString() });
    }

    disconnectedCallback() {
        this.cleanup();
    }

    // Computed Properties
    get isBasicStep() {
        return this.currentStep === 'basic';
    }

    get isRatingsStep() {
        return this.currentStep === 'ratings';
    }

    get isMediaStep() {
        return this.currentStep === 'media';
    }

    get isReviewStep() {
        return this.currentStep === 'review';
    }

    get isFirstStep() {
        return this.stepIndex === 0;
    }

    get isLastStep() {
        return this.stepIndex === this.steps.length - 1;
    }

    get canProceedToNext() {
        switch (this.currentStep) {
            case 'basic':
                return this.selectedJobApplicationId && 
                       this.feedbackData.interviewType && 
                       this.feedbackData.interviewDate;
            case 'ratings':
                return this.feedbackData.overallRating > 0;
            case 'media':
                return true; // Media is optional
            case 'review':
                return true;
            default:
                return false;
        }
    }

    get cannotProceed() {
        return !this.canProceedToNext;
    }

    get voiceMemoSummary() {
        return this.hasVoiceMemo ? 'Yes' : 'No';
    }

    get canAddMorePhotos() {
        return this.attachedPhotos.length < this.maxPhotos;
    }

    get hasPhotos() {
        return this.attachedPhotos.length > 0;
    }

    get submitButtonLabel() {
        return this.isOffline ? 'Save Offline' : 'Submit Feedback';
    }

    get formattedInterviewDate() {
        if (!this.feedbackData.interviewDate) return '';
        return new Date(this.feedbackData.interviewDate).toLocaleString();
    }

    get overallRatingFillStyle() {
        const percentage = (this.feedbackData.overallRating / 5) * 100;
        return `width: ${percentage}%`;
    }

    get playButtonIcon() {
        return this.audioElement && !this.audioElement.paused ? 'utility:pause' : 'utility:play';
    }

    get toastIcon() {
        const iconMap = {
            success: 'utility:success',
            error: 'utility:error',
            warning: 'utility:warning',
            info: 'utility:info'
        };
        return iconMap[this.toastVariant] || 'utility:info';
    }

    get hasPendingSync() {
        return this.offlineStorage.length > 0;
    }

    get hasOfflineData() {
        return this.offlineStorage.length > 0;
    }

    get offlineDataCount() {
        return this.offlineStorage.length;
    }

    get locationEnabled() {
        return this.enableLocationCapture && this.hasLocation;
    }

    // Event Handlers
    handleJobApplicationChange(event) {
        this.selectedJobApplicationId = event.detail.value;
        this.updateFeedback({ jobApplicationId: event.detail.value });
    }

    handleInterviewTypeChange(event) {
        this.updateFeedback({ interviewType: event.detail.value });
    }

    handleInterviewDateChange(event) {
        this.updateFeedback({ interviewDate: event.detail.value });
    }

    handleQuickNotesChange(event) {
        this.updateFeedback({ quickNotes: event.detail.value });
    }

    handleOverallRatingChange(event) {
        this.updateFeedback({ overallRating: parseFloat(event.target.value) });
        this.updateSliderFill(event.target);
    }

    handleCompetencyRatingChange(event) {
        const competencyName = event.target.dataset.competency;
        const rating = parseFloat(event.target.value);
        
        this.competencyRatings = this.competencyRatings.map(comp => {
            if (comp.name === competencyName) {
                return {
                    ...comp,
                    rating: rating,
                    fillStyle: `width: ${(rating / 5) * 100}%`
                };
            }
            return comp;
        });
        
        this.updateSliderFill(event.target);
    }

    handleSliderTouch(event) {
        // Provide haptic feedback on supported devices
        if (navigator.vibrate) {
            navigator.vibrate(10);
        }
        this.updateSliderFill(event.target);
    }

    handleSliderTouchEnd() {
        // Additional haptic feedback on release
        if (navigator.vibrate) {
            navigator.vibrate(20);
        }
    }

    handleQuickFeedbackToggle(event) {
        const value = event.target.dataset.value;
        
        this.quickFeedbackOptions = this.quickFeedbackOptions.map(option => {
            if (option.value === value) {
                const newSelected = option.selected === 'brand' ? 'neutral' : 'brand';
                return { ...option, selected: newSelected };
            }
            return option;
        });
    }

    // Navigation Methods
    handleNext() {
        if (this.canProceedToNext) {
            this.stepIndex = Math.min(this.stepIndex + 1, this.steps.length - 1);
            this.currentStep = this.steps[this.stepIndex];
            this.scrollToTop();
        }
    }

    handlePrevious() {
        this.stepIndex = Math.max(this.stepIndex - 1, 0);
        this.currentStep = this.steps[this.stepIndex];
        this.scrollToTop();
    }

    // Voice Recording Methods
    async startVoiceRecording() {
        try {
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            this.mediaRecorder = new MediaRecorder(stream);
            this.audioChunks = [];
            
            this.mediaRecorder.ondataavailable = (event) => {
                this.audioChunks.push(event.data);
            };
            
            this.mediaRecorder.onstop = () => {
                this.voiceBlob = new Blob(this.audioChunks, { type: this.mediaRecorder.mimeType || 'audio/webm' });
                this.hasVoiceMemo = true;
                this.voiceMemoLength = Math.floor((Date.now() - this.recordingStartTime) / 1000);
                stream.getTracks().forEach(track => track.stop());
            };
            
            this.mediaRecorder.start();
            this.isRecording = true;
            this.recordingStartTime = Date.now();
            this.startRecordingTimer();
            
            this.showToastMessage('Recording started', 'info');
            
        } catch (error) {
            console.error('Error starting recording:', error);
            this.showToastMessage('Could not start recording. Please check microphone permissions.', 'error');
        }
    }

    stopVoiceRecording() {
        if (this.mediaRecorder && this.isRecording) {
            this.mediaRecorder.stop();
            this.isRecording = false;
            this.stopRecordingTimer();
            this.showToastMessage('Recording saved', 'success');
        }
    }

    cancelVoiceRecording() {
        if (this.mediaRecorder && this.isRecording) {
            this.mediaRecorder.stop();
            this.isRecording = false;
            this.hasVoiceMemo = false;
            this.voiceBlob = null;
            this.stopRecordingTimer();
            this.showToastMessage('Recording cancelled', 'info');
        }
    }

    toggleVoicePlayback() {
        if (!this.audioElement && this.voiceBlob) {
            this.audioElement = new Audio(URL.createObjectURL(this.voiceBlob));
            this.audioElement.ontimeupdate = () => {
                const progress = (this.audioElement.currentTime / this.audioElement.duration) * 100;
                this.audioProgressStyle = `width: ${progress}%`;
            };
            this.audioElement.onended = () => {
                this.audioProgressStyle = 'width: 0%';
            };
        }
        
        if (this.audioElement) {
            if (this.audioElement.paused) {
                this.audioElement.play();
            } else {
                this.audioElement.pause();
            }
        }
    }

    deleteVoiceMemo() {
        this.hasVoiceMemo = false;
        this.voiceBlob = null;
        this.voiceMemoLength = 0;
        this.audioProgressStyle = 'width: 0%';
        
        if (this.audioElement) {
            this.audioElement.pause();
            this.audioElement = null;
        }
        
        this.showToastMessage('Voice memo deleted', 'info');
    }

    // Photo Methods
    triggerPhotoUpload() {
        const input = this.refs.photoInput;
        if (input) {
            input.click();
        }
    }

    handlePhotoUpload(event) {
        const files = Array.from(event.target.files);
        const remainingSlots = this.maxPhotos - this.attachedPhotos.length;
        const filesToProcess = files.slice(0, remainingSlots);
        
        filesToProcess.forEach((file, index) => {
            if (file.type.startsWith('image/')) {
                const reader = new FileReader();
                reader.onload = (e) => {
                    const photo = {
                        id: Date.now() + index,
                        name: file.name,
                        url: e.target.result,
                        file: file,
                        size: file.size
                    };
                    this.attachedPhotos = [...this.attachedPhotos, photo];
                };
                reader.readAsDataURL(file);
            }
        });
        
        if (filesToProcess.length > 0) {
            this.showToastMessage(`${filesToProcess.length} photo(s) added`, 'success');
        }
        
        // Reset input
        event.target.value = '';
    }

    deletePhoto(event) {
        const photoId = parseInt(event.target.dataset.photoId, 10);
        this.attachedPhotos = this.attachedPhotos.filter(photo => photo.id !== photoId);
        this.showToastMessage('Photo removed', 'info');
    }

    // Location Methods
    async captureLocation() {
        if (!navigator.geolocation) {
            this.showToastMessage('Geolocation is not supported by this device', 'error');
            return;
        }
        
        this.isCapturingLocation = true;
        
        const options = {
            enableHighAccuracy: true,
            timeout: 10000,
            maximumAge: 60000
        };
        
        navigator.geolocation.getCurrentPosition(
            (position) => {
                this.locationData = {
                    latitude: position.coords.latitude.toFixed(6),
                    longitude: position.coords.longitude.toFixed(6),
                    accuracy: position.coords.accuracy,
                    timestamp: new Date().toISOString()
                };
                
                this.hasLocation = true;
                this.isCapturingLocation = false;
                this.reverseGeocode();
                this.showToastMessage('Location captured', 'success');
            },
            (error) => {
                console.error('Geolocation error:', error);
                this.isCapturingLocation = false;
                
                let message = 'Could not get location';
                switch (error.code) {
                    case error.PERMISSION_DENIED:
                        message = 'Location access denied. Please enable location permissions.';
                        break;
                    case error.POSITION_UNAVAILABLE:
                        message = 'Location information unavailable.';
                        break;
                    case error.TIMEOUT:
                        message = 'Location request timed out.';
                        break;
                    default:
                }
                
                this.showToastMessage(message, 'error');
            },
            options
        );
    }

    async reverseGeocode() {
        // Simple reverse geocoding using a public API
        try {
            const response = await fetch(
                `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${this.locationData.latitude}&longitude=${this.locationData.longitude}&localityLanguage=en`
            );
            
            if (response.ok) {
                const data = await response.json();
                this.locationData = {
                    ...this.locationData,
                    address: [data.city, data.principalSubdivision, data.countryName].filter(Boolean).join(', ')
                };
            }
        } catch (error) {
            console.error('Reverse geocoding failed:', error);
            // Continue without address - coordinates are still captured
        }
    }

    clearLocation() {
        this.hasLocation = false;
        this.locationData = {};
        this.showToastMessage('Location cleared', 'info');
    }

    // Submit Methods
    async handleSubmit() {
        this.isSubmitting = true;
        this.loadingMessage = this.isOffline ? 'Saving offline...' : 'Submitting feedback...';
        
        try {
            const feedbackRecord = await this.prepareFeedbackRecord();
            
            if (this.isOffline) {
                this.saveOffline(feedbackRecord);
            } else {
                await this.submitOnline(feedbackRecord);
                this.showToastMessage('Feedback submitted successfully!', 'success');
            }
            this.resetForm();
            
        } catch (error) {
            console.error('Submit error:', error);
            this.showToastMessage(reduceError(error), 'error');
        } finally {
            this.isSubmitting = false;
        }
    }

    async prepareFeedbackRecord() {
        const selectedQuickFeedback = this.quickFeedbackOptions
            .filter(option => option.selected === 'brand')
            .map(option => option.label);
        
        return {
            jobApplicationId: this.feedbackData.jobApplicationId,
            interviewType: this.feedbackData.interviewType,
            interviewDate: this.feedbackData.interviewDate,
            overallRating: this.feedbackData.overallRating,
            strengths: selectedQuickFeedback.join('; '),
            areasForImprovement: this.feedbackData.quickNotes,
            additionalComments: `Quick feedback: ${selectedQuickFeedback.join(', ')}`,
            competencyRatings: this.competencyRatings.map(({ name, rating }) => ({ name, rating })),
            attachments: await this.collectAttachments()
        };
    }

    /** Plain base64 records, so the same shape can be uploaded now or stored offline. */
    async collectAttachments() {
        const attachments = this.attachedPhotos.map((photo) => ({
            fileName: photo.name,
            contentType: photo.file.type,
            base64Data: photo.url.split(',')[1]
        }));
        if (this.voiceBlob) {
            const contentType = this.voiceBlob.type.split(';')[0];
            attachments.push({
                fileName: `voice-memo-${Date.now()}.${contentType.split('/')[1]}`,
                contentType,
                base64Data: await this.readAsBase64(this.voiceBlob)
            });
        }
        return attachments;
    }

    readAsBase64(blob) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result.split(',')[1]);
            reader.onerror = () => reject(reader.error);
            reader.readAsDataURL(blob);
        });
    }

    async submitOnline({ attachments = [], ...feedbackRecord }) {
        const saved = await createInterviewFeedback({ feedbackData: JSON.stringify(feedbackRecord) });
        const uploads = await Promise.allSettled(
            attachments.map((attachment) => uploadFeedbackAttachment({ feedbackId: saved.Id, ...attachment }))
        );
        // The feedback itself is saved, so report lost files without inviting a duplicate submit
        const failed = uploads.filter((upload) => upload.status === 'rejected').length;
        if (failed) {
            this.dispatchEvent(
                new ShowToastEvent({
                    title: 'Some files were not attached',
                    message: `Your feedback was saved, but ${failed} file(s) could not be uploaded.`,
                    variant: 'warning'
                })
            );
        }
    }

    saveOffline(feedbackRecord) {
        this.offlineStorage = [...this.offlineStorage, { id: Date.now(), data: feedbackRecord }];
        // Throws when storage is full, which keeps the form as it is
        this.saveToLocalStorage();
        this.showToastMessage('Feedback saved offline. Will sync when online.', 'success');
    }

    // Utility Methods
    updateFeedback(changes) {
        this.feedbackData = { ...this.feedbackData, ...changes };
    }

    initializeComponent() {
        this.currentStep = this.steps[0];
        this.stepIndex = 0;
    }

    initializeCompetencyRatings() {
        this.competencyRatings = [
            { name: 'Technical Skills', rating: 3, fillStyle: 'width: 60%' },
            { name: 'Communication', rating: 3, fillStyle: 'width: 60%' },
            { name: 'Problem Solving', rating: 3, fillStyle: 'width: 60%' },
            { name: 'Cultural Fit', rating: 3, fillStyle: 'width: 60%' },
            { name: 'Leadership', rating: 3, fillStyle: 'width: 60%' }
        ];
    }

    setupOfflineDetection() {
        this.isOffline = !navigator.onLine;
        
        this.onlineListener = () => {
            this.isOffline = false;
            this.showToastMessage('Back online', 'success');
            this.syncOfflineData();
        };
        this.offlineListener = () => {
            this.isOffline = true;
            this.showToastMessage('You are offline. Data will be saved locally.', 'warning');
        };
        window.addEventListener('online', this.onlineListener);
        window.addEventListener('offline', this.offlineListener);
    }

    loadOfflineData() {
        try {
            const stored = localStorage.getItem('mobileFeedbackOffline');
            if (stored) {
                this.offlineStorage = JSON.parse(stored);
            }
        } catch (error) {
            console.error('Error loading offline data:', error);
        }
    }

    saveToLocalStorage() {
        localStorage.setItem('mobileFeedbackOffline', JSON.stringify(this.offlineStorage));
    }

    async syncOfflineData() {
        if (!this.hasPendingSync || this.isOffline || this.isSyncing) return;
        this.isSyncing = true;
        try {
            // One at a time, dropping each as it saves, so a failure never re-sends the earlier ones
            while (this.offlineStorage.length) {
                // eslint-disable-next-line no-await-in-loop
                await this.submitOnline(this.offlineStorage[0].data);
                this.offlineStorage = this.offlineStorage.slice(1);
                this.saveToLocalStorage();
            }
            this.showToastMessage('All offline data synced successfully', 'success');
        } catch (error) {
            this.showToastMessage(`Some feedback is still waiting to sync. ${reduceError(error)}`, 'error');
        } finally {
            this.isSyncing = false;
        }
    }

    updateSliderFill(slider) {
        const value = parseFloat(slider.value);
        const percentage = (value / 5) * 100;
        const track = slider.nextElementSibling?.querySelector('.slider-fill');
        if (track) {
            track.style.width = `${percentage}%`;
        }
    }

    startRecordingTimer() {
        // eslint-disable-next-line @lwc/lwc/no-async-operation
        this.recordingInterval = setInterval(() => {
            const elapsed = Math.floor((Date.now() - this.recordingStartTime) / 1000);
            const minutes = Math.floor(elapsed / 60).toString().padStart(2, '0');
            const seconds = (elapsed % 60).toString().padStart(2, '0');
            this.recordingTime = `${minutes}:${seconds}`;
            
            // Auto-stop at max length
            if (elapsed >= this.maxVoiceMemoLength) {
                this.stopVoiceRecording();
            }
        }, 1000);
    }

    stopRecordingTimer() {
        if (this.recordingInterval) {
            clearInterval(this.recordingInterval);
            this.recordingInterval = null;
        }
    }

    scrollToTop() {
        const content = this.template.querySelector('.mobile-content');
        if (content) {
            content.scrollTop = 0;
        }
    }

    resetForm() {
        this.feedbackData = {
            jobApplicationId: '',
            interviewType: '',
            interviewDate: new Date().toISOString(),
            overallRating: 3,
            quickNotes: '',
            strengths: '',
            improvements: '',
            additionalComments: ''
        };
        
        this.initializeCompetencyRatings();
        this.attachedPhotos = [];
        this.hasVoiceMemo = false;
        this.voiceBlob = null;
        this.hasLocation = false;
        this.locationData = {};
        this.selectedJobApplicationId = '';
        
        this.quickFeedbackOptions = this.quickFeedbackOptions.map(option => ({
            ...option,
            selected: 'neutral'
        }));
        
        this.currentStep = 'basic';
        this.stepIndex = 0;
    }

    showToastMessage(message, variant = 'info') {
        this.toastMessage = message;
        this.toastVariant = variant;
        this.showToast = true;
        
        // Auto-hide after 3 seconds
        // eslint-disable-next-line @lwc/lwc/no-async-operation
        setTimeout(() => {
            this.hideToast();
        }, 3000);
    }

    hideToast() {
        this.showToast = false;
    }

    cleanup() {
        window.removeEventListener('online', this.onlineListener);
        window.removeEventListener('offline', this.offlineListener);
        this.stopRecordingTimer();
        
        if (this.mediaRecorder && this.isRecording) {
            this.mediaRecorder.stop();
        }
        
        if (this.audioElement) {
            this.audioElement.pause();
            this.audioElement = null;
        }
        
        if (this.geolocationWatchId) {
            navigator.geolocation.clearWatch(this.geolocationWatchId);
        }
    }
}