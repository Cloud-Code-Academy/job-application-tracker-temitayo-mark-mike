import { LightningElement, api, wire } from 'lwc';
import { getRecord, getFieldValue } from 'lightning/uiRecordApi';
import { NavigationMixin } from 'lightning/navigation';
import { refreshApex } from '@salesforce/apex';
import getJobApplicationStats from '@salesforce/apex/ApplicationAnalyticsService.getJobApplicationStats';
import getRecentApplications from '@salesforce/apex/ApplicationAnalyticsService.getRecentApplications';
import { formatCurrency, formatDate, formatPercent, reduceError, statusDotStyle, toStatusBars } from 'c/trackerUtils';

import COMPANY_NAME_FIELD from '@salesforce/schema/Job_Application__c.Company_Name__c';
import POSITION_TITLE_FIELD from '@salesforce/schema/Job_Application__c.Position_Title__c';
import STATUS_FIELD from '@salesforce/schema/Job_Application__c.Status__c';
import APPLICATION_DATE_FIELD from '@salesforce/schema/Job_Application__c.Application_Date__c';

const FIELDS = [COMPANY_NAME_FIELD, POSITION_TITLE_FIELD, STATUS_FIELD, APPLICATION_DATE_FIELD];

export default class JobApplicationDashboard extends NavigationMixin(LightningElement) {
    @api recordId;

    isLoading = true;
    errorMessage;
    stats;
    recentApplications = [];
    selectedTimeframe = '90';
    wiredStatsResult;
    wiredRecentResult;

    timeframeOptions = [
        { label: 'Last 7 days', value: '7' },
        { label: 'Last 30 days', value: '30' },
        { label: 'Last 90 days', value: '90' },
        { label: 'All time', value: 'all' }
    ];

    @wire(getRecord, { recordId: '$recordId', fields: FIELDS })
    currentRecord;

    @wire(getJobApplicationStats, { timeframeDays: '$selectedTimeframe' })
    wiredStats(result) {
        this.wiredStatsResult = result;
        if (result.data) {
            this.stats = result.data;
            this.errorMessage = undefined;
            this.isLoading = false;
        } else if (result.error) {
            this.stats = undefined;
            this.errorMessage = reduceError(result.error);
            this.isLoading = false;
        }
    }

    @wire(getRecentApplications, { limitCount: 5 })
    wiredRecent(result) {
        this.wiredRecentResult = result;
        this.recentApplications = (result.data || []).map((app) => ({
            id: app.Id,
            company: app.Company_Name__c,
            position: app.Position_Title__c,
            status: app.Status__c,
            dotStyle: statusDotStyle(app.Status__c),
            salary: app.Salary__c ? formatCurrency(app.Salary__c) : ''
        }));
    }

    get heading() {
        return getFieldValue(this.currentRecord?.data, COMPANY_NAME_FIELD) || 'Job application dashboard';
    }

    get subheading() {
        const record = this.currentRecord?.data;
        if (!record) return 'Your job search in numbers';
        const applied = formatDate(getFieldValue(record, APPLICATION_DATE_FIELD));
        return [
            getFieldValue(record, POSITION_TITLE_FIELD),
            getFieldValue(record, STATUS_FIELD),
            applied && `applied ${applied}`
        ]
            .filter(Boolean)
            .join(', ');
    }

    get hasData() {
        return this.stats?.totalApplications > 0;
    }

    get metrics() {
        const { totalApplications, submittedApplications, responsesReceived, interviewsScheduled } = this.stats;
        const rate = (count) => formatPercent(submittedApplications ? (count / submittedApplications) * 100 : 0);
        const ofSubmitted = (count) => `${count} of ${submittedApplications} submitted`;
        return [
            { label: 'Applications', value: totalApplications, note: `${submittedApplications} submitted` },
            { label: 'Response rate', value: rate(responsesReceived), note: ofSubmitted(responsesReceived) },
            { label: 'Interview rate', value: rate(interviewsScheduled), note: ofSubmitted(interviewsScheduled) },
            { label: 'Average salary', value: formatCurrency(this.stats.averageSalary), note: this.salaryRange }
        ];
    }

    get salaryRange() {
        const { minSalary, maxSalary } = this.stats;
        return maxSalary ? `${formatCurrency(minSalary)} to ${formatCurrency(maxSalary)}` : 'No salaries listed';
    }

    get statusBars() {
        return toStatusBars(this.stats.statusBreakdown);
    }

    handleTimeframeChange(event) {
        this.isLoading = true;
        this.selectedTimeframe = event.detail.value;
    }

    async handleRefresh() {
        this.isLoading = true;
        try {
            await Promise.all([refreshApex(this.wiredStatsResult), refreshApex(this.wiredRecentResult)]);
        } catch (error) {
            this.errorMessage = reduceError(error);
        } finally {
            this.isLoading = false;
        }
    }

    handleApplicationClick(event) {
        this[NavigationMixin.Navigate]({
            type: 'standard__recordPage',
            attributes: {
                recordId: event.currentTarget.dataset.id,
                objectApiName: 'Job_Application__c',
                actionName: 'view'
            }
        });
    }

    handleViewAllApplications() {
        this[NavigationMixin.Navigate]({
            type: 'standard__objectPage',
            attributes: { objectApiName: 'Job_Application__c', actionName: 'list' }
        });
    }
}
