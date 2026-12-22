/**
 * @description Tests that saving interview feedback updates the job application status
 * without breaking the Status__c picklist or the Status_Progression_Validation rule
 */
@IsTest
private inherited sharing class InterviewFeedbackTriggerTest {
    
    @IsTest
    static void testLowRatingSavesAndClosesApplication() {
        Job_Application__c jobApp = createJobApp('Interviewing');
        Interview_Feedback__c feedback = buildFeedback(jobApp.Id, 2.0);
        
        Test.startTest();
        Database.SaveResult result = Database.insert(feedback, false);
        Test.stopTest();
        
        System.assert(result.isSuccess(), 'Feedback rated 2.0 should save: ' + result.getErrors());
        System.assertEquals(1, [SELECT COUNT() FROM Interview_Feedback__c WHERE Id = :feedback.Id],
            'Feedback should be stored');
        System.assertEquals('Closed', getStatus(jobApp.Id), 'Low rating should close the application');
    }
    
    @IsTest
    static void testRatingJustAboveThresholdKeepsInterviewing() {
        Job_Application__c jobApp = createJobApp('Applied');
        
        Test.startTest();
        insert buildFeedback(jobApp.Id, 2.1);
        Test.stopTest();
        
        System.assertEquals('Interviewing', getStatus(jobApp.Id), 'Rating above 2.0 should not close the application');
    }
    
    @IsTest
    static void testRaisingRatingAfterCloseSavesAndStaysClosed() {
        Job_Application__c jobApp = createJobApp('Interviewing');
        Interview_Feedback__c feedback = buildFeedback(jobApp.Id, 2.0);
        insert feedback;
        
        Test.startTest();
        feedback.Overall_Rating__c = 4.0;
        Database.SaveResult result = Database.update(feedback, false);
        Test.stopTest();
        
        System.assert(result.isSuccess(), 'Feedback on a closed application should save: ' + result.getErrors());
        System.assertEquals('Closed', getStatus(jobApp.Id), 'Feedback should not reopen a closed application');
    }
    
    @IsTest
    static void testFeedbackDoesNotChangeAcceptedApplication() {
        Job_Application__c jobApp = createJobApp('Accepted');
        
        Test.startTest();
        insert new List<Interview_Feedback__c>{
            buildFeedback(jobApp.Id, 2.0),
            buildFeedback(jobApp.Id, 4.0)
        };
        Test.stopTest();
        
        System.assertEquals('Accepted', getStatus(jobApp.Id), 'Feedback should not change an accepted application');
    }
    
    @IsTest
    static void testMultipleFeedbackForSameApplicationInOneInsert() {
        Job_Application__c jobApp = createJobApp('Applied');
        
        Test.startTest();
        insert new List<Interview_Feedback__c>{
            buildFeedback(jobApp.Id, 4.0),
            buildFeedback(jobApp.Id, 2.0),
            buildFeedback(jobApp.Id, 3.0)
        };
        Test.stopTest();
        
        System.assertEquals('Closed', getStatus(jobApp.Id), 'A low rating in the batch should close the application');
    }
    
    private static Job_Application__c createJobApp(String status) {
        return TestDataFactory.createJobApplication(null, null, status, null, true);
    }
    
    // InterviewFeedbackTestDataFactory is not used: it references fields that do not exist
    private static Interview_Feedback__c buildFeedback(Id jobAppId, Decimal overallRating) {
        return new Interview_Feedback__c(
            Job_Application__c = jobAppId,
            Interview_Round__c = 'Round 1',
            Interview_Type__c = 'Technical Interview',
            Interview_Date__c = DateTime.now().addDays(-1),
            Overall_Rating__c = overallRating,
            Feedback_Status__c = 'Submitted',
            Feedback_Source__c = 'Interviewer'
        );
    }
    
    private static String getStatus(Id jobAppId) {
        return [SELECT Status__c FROM Job_Application__c WHERE Id = :jobAppId].Status__c;
    }
}
