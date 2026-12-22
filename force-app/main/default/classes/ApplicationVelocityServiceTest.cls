/**
 * @description Tests for ApplicationVelocityService. Field history is not written in
 *              tests, so the calculation is exercised with constructed status changes.
 */
@isTest
private inherited sharing class ApplicationVelocityServiceTest {

    @isTest
    static void averagesDaysToFirstMatchingStatus() {
        List<Job_Application__c> apps = TestDataFactory.createJobApplications(2, 'Applied', false);
        apps[0].Application_Date__c = Date.today().addDays(-20);
        apps[1].Application_Date__c = Date.today().addDays(-10);
        insert apps;

        List<ApplicationVelocityService.StatusChange> changes = new List<ApplicationVelocityService.StatusChange>{
            new ApplicationVelocityService.StatusChange(apps[0].Id, 'Interviewing', Date.today().addDays(-10)),
            new ApplicationVelocityService.StatusChange(apps[0].Id, 'Negotiating', Date.today()),
            new ApplicationVelocityService.StatusChange(apps[1].Id, 'Interviewing', Date.today().addDays(-5))
        };

        System.assertEquals(7.5, ApplicationVelocityService.averageDaysToStatus(
            apps, changes, ApplicationVelocityService.RESPONSE_STATUSES), 'Average of 10 and 5 days');
        System.assertEquals(20, ApplicationVelocityService.averageDaysToStatus(
            apps, changes, ApplicationVelocityService.OFFER_STATUSES), 'Only one application reached an offer');
    }

    @isTest
    static void returnsNullWithoutHistory() {
        List<Job_Application__c> apps = TestDataFactory.createJobApplications(1, 'Applied', true);
        System.assertEquals(0, ApplicationVelocityService.getStatusChanges(new List<Job_Application__c>()).size());
        System.assertEquals(null, ApplicationVelocityService.averageDaysToStatus(
            apps, ApplicationVelocityService.getStatusChanges(apps), ApplicationVelocityService.RESPONSE_STATUSES),
            'No measurement must not become a number');
    }
}
