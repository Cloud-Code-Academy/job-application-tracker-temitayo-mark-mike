/**
 * @description Tests how saving interview feedback changes the application's status
 */
@IsTest
private class InterviewFeedbackStatusTest {

    private static Interview_Feedback__c feedback(Id jobAppId, Decimal rating) {
        return new Interview_Feedback__c(
            Job_Application__c = jobAppId,
            Interview_Type__c = 'Technical Interview',
            Interview_Round__c = 'Round 1',
            Feedback_Source__c = 'Interviewer',
            Feedback_Status__c = 'Submitted',
            Interview_Date__c = System.now().addDays(-1),
            Overall_Rating__c = rating
        );
    }

    private static String statusOf(Id jobAppId) {
        return [SELECT Status__c FROM Job_Application__c WHERE Id = :jobAppId].Status__c;
    }

    @IsTest
    static void lowRatingSavesAndClosesTheApplication() {
        Job_Application__c jobApp = TestDataFactory.createJobApplication(null, null, 'Interviewing', null, true);

        Test.startTest();
        insert feedback(jobApp.Id, 2.0);
        Test.stopTest();

        System.assertEquals(1, [SELECT COUNT() FROM Interview_Feedback__c WHERE Job_Application__c = :jobApp.Id], 'Feedback should save');
        System.assertEquals('Closed', statusOf(jobApp.Id), 'Low rating should close the application');
    }

    @IsTest
    static void ratingAboveTwoMovesToInterviewing() {
        Job_Application__c jobApp = TestDataFactory.createJobApplication(null, null, 'Applied', null, true);

        Test.startTest();
        insert feedback(jobApp.Id, 2.1);
        Test.stopTest();

        System.assertEquals('Interviewing', statusOf(jobApp.Id), 'Application should move to Interviewing');
    }

    @IsTest
    static void lateFeedbackLeavesFinishedApplicationsAlone() {
        Job_Application__c closed = TestDataFactory.createJobApplication(null, null, 'Closed', null, true);
        Job_Application__c accepted = TestDataFactory.createJobApplication(null, null, 'Accepted', null, true);

        Test.startTest();
        insert new List<Interview_Feedback__c>{ feedback(closed.Id, 4.5), feedback(accepted.Id, 1.5) };
        Test.stopTest();

        System.assertEquals('Closed', statusOf(closed.Id), 'Closed application should stay closed');
        System.assertEquals('Accepted', statusOf(accepted.Id), 'Accepted application should stay accepted');
    }

    @IsTest
    static void severalFeedbackRecordsForOneApplicationSaveTogether() {
        Job_Application__c jobApp = TestDataFactory.createJobApplication(null, null, 'Applied', null, true);

        Test.startTest();
        insert new List<Interview_Feedback__c>{ feedback(jobApp.Id, 1.5), feedback(jobApp.Id, 4.5) };
        Test.stopTest();

        System.assertEquals('Closed', statusOf(jobApp.Id), 'Closed should win, as it would one save at a time');
    }
}
