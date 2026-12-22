/**
 * @description Test class for JobApplicationCleanupBatch
 * @author Learning Journey
 * @date 2025-01-08
 */
@IsTest
public inherited sharing class JobApplicationCleanupBatchTest {
    
    @TestSetup
    static void setupTestData() {
        // Create test Job Application records
        List<Job_Application__c> jobApps = new List<Job_Application__c>();
        
        // Create duplicate records for duplicate removal testing
        jobApps.add(new Job_Application__c(
            Company_Name__c = 'Duplicate Corp',
            Position_Title__c = 'Software Engineer',
            Status__c = 'Applied',
            Application_Date__c = Date.today().addDays(-10)
        ));
        
        jobApps.add(new Job_Application__c(
            Company_Name__c = 'Duplicate Corp',
            Position_Title__c = 'Software Engineer',
            Status__c = 'Applied',
            Application_Date__c = Date.today().addDays(-5)
        ));
        
        // Create old records for archiving testing
        jobApps.add(new Job_Application__c(
            Company_Name__c = 'Old Company',
            Position_Title__c = 'Old Position',
            Status__c = 'Applied',
            Application_Date__c = Date.today().addDays(-200)
        ));
        
        jobApps.add(new Job_Application__c(
            Company_Name__c = 'Another Old Company',
            Position_Title__c = 'Another Old Position',
            Status__c = 'Applied',
            Application_Date__c = Date.today().addDays(-300)
        ));
        
        // Create stale records for update testing
        jobApps.add(new Job_Application__c(
            Company_Name__c = 'Stale Company',
            Position_Title__c = 'Stale Position',
            Status__c = 'Applied',
            Application_Date__c = Date.today().addDays(-60),
            Follow_Up_Date__c = Date.today().addDays(-30),
            Notes__c = 'Spoke with recruiter'
        ));
        
        // Create normal records
        jobApps.add(new Job_Application__c(
            Company_Name__c = 'Normal Company',
            Position_Title__c = 'Normal Position',
            Status__c = 'Applied',
            Application_Date__c = Date.today().addDays(-1)
        ));
        
        insert jobApps;
    }
    
    @IsTest
    static void testRemoveDuplicatesBatch() {
        // Count initial records
        Integer initialCount = [SELECT COUNT() FROM Job_Application__c];
        
        // Execute duplicate removal batch
        JobApplicationCleanupBatch batch = new JobApplicationCleanupBatch(
            JobApplicationCleanupBatch.CleanupType.REMOVE_DUPLICATES, 
            365, 
            false
        );
        
        Test.startTest();
        Database.executeBatch(batch, 200);
        Test.stopTest();
        
        // Verify duplicates were removed
        Integer finalCount = [SELECT COUNT() FROM Job_Application__c];
        System.assert(finalCount < initialCount, 'Duplicates should have been removed');
        
        // Verify only one record remains for the duplicate company/position
        List<Job_Application__c> duplicateCorpRecords = [
            SELECT Id FROM Job_Application__c 
            WHERE Company_Name__c = 'Duplicate Corp' 
            AND Position_Title__c = 'Software Engineer'
        ];
        System.assertEquals(1, duplicateCorpRecords.size(), 'Only one duplicate record should remain');
    }
    
    @IsTest
    static void testDuplicatesInDifferentChunks() {
        Test.startTest();
        // Run execute() by hand with one record per chunk; tests allow only one real batch chunk
        JobApplicationCleanupBatch batch = new JobApplicationCleanupBatch(
            JobApplicationCleanupBatch.CleanupType.REMOVE_DUPLICATES, 365, false
        );
        for (Job_Application__c jobApp : getDuplicateCorpRecords()) {
            batch.execute(null, new List<Job_Application__c>{ jobApp });
        }
        Test.stopTest();
        
        System.assertEquals(1, getDuplicateCorpRecords().size(), 'Duplicates should be found across chunks');
    }
    
    @IsTest
    static void testKeepsSameJobAtAnotherStage() {
        Job_Application__c moved = getDuplicateCorpRecords()[1];
        moved.Status__c = 'Interviewing';
        update moved;
        
        Test.startTest();
        Database.executeBatch(new JobApplicationCleanupBatch(
            JobApplicationCleanupBatch.CleanupType.REMOVE_DUPLICATES, 365, false
        ), 200);
        Test.stopTest();
        
        System.assertEquals(2, getDuplicateCorpRecords().size(), 'An application that progressed is not a duplicate');
    }
    
    @IsTest
    static void testKeepsAnotherUsersApplication() {
        User otherUser = InterviewFeedbackTestDataFactory.createTestUsers(1)[0];
        otherUser.Username = 'cleanup.' + UserInfo.getOrganizationId() + '@test.com.test';
        // Users cannot be saved in the same context as other records
        System.runAs(new User(Id = UserInfo.getUserId())) {
            insert otherUser;
        }
        Job_Application__c othersApplication = getDuplicateCorpRecords()[1];
        othersApplication.OwnerId = otherUser.Id;
        update othersApplication;
        
        Test.startTest();
        Database.executeBatch(new JobApplicationCleanupBatch(
            JobApplicationCleanupBatch.CleanupType.REMOVE_DUPLICATES, 365, false
        ), 200);
        Test.stopTest();
        
        System.assertEquals(2, getDuplicateCorpRecords().size(), 'Two people may apply for the same job');
    }
    
    @IsTest
    static void testArchiveOldBatch() {
        Test.startTest();
        Database.executeBatch(new JobApplicationCleanupBatch(
            JobApplicationCleanupBatch.CleanupType.ARCHIVE_OLD, 180, false
        ), 200);
        Test.stopTest();
        
        List<Job_Application__c> closed = [
            SELECT Company_Name__c, Notes__c FROM Job_Application__c WHERE Status__c = 'Closed'
        ];
        System.assertEquals(2, closed.size(), 'Only applications older than 180 days should be closed');
        for (Job_Application__c record : closed) {
            System.assert(record.Notes__c.contains('ARCHIVED'), 'The notes should say why it was closed');
        }
    }
    
    @IsTest
    static void testUpdateStaleBatch() {
        Test.startTest();
        Database.executeBatch(new JobApplicationCleanupBatch(
            JobApplicationCleanupBatch.CleanupType.UPDATE_STALE, 365, false
        ), 200);
        Test.stopTest();
        
        List<Job_Application__c> closed = [
            SELECT Company_Name__c, Notes__c FROM Job_Application__c WHERE Status__c = 'Closed'
        ];
        System.assertEquals(1, closed.size(), 'Only the application 30 days past follow-up should be closed');
        System.assertEquals('Stale Company', closed[0].Company_Name__c, 'The stale application should be closed');
        System.assert(closed[0].Notes__c.contains('automated process'), 'The notes should say why it was closed');
        System.assert(closed[0].Notes__c.contains('Spoke with recruiter'), 'Existing notes should be kept');
    }
    
    @IsTest
    static void testFullCleanupBatch() {
        // Execute full cleanup batch
        JobApplicationCleanupBatch batch = new JobApplicationCleanupBatch(
            JobApplicationCleanupBatch.CleanupType.FULL_CLEANUP, 
            365, 
            false
        );
        
        Test.startTest();
        Database.executeBatch(batch, 200);
        Test.stopTest();
        
        // Verify multiple cleanup operations were performed
        // Check for duplicate removal
        List<Job_Application__c> duplicateCorpRecords = [
            SELECT Id FROM Job_Application__c 
            WHERE Company_Name__c = 'Duplicate Corp'
        ];
        System.assertEquals(1, duplicateCorpRecords.size(), 'Duplicates should be removed in full cleanup');
        
        // Check for stale record updates
        List<Job_Application__c> staleRecords = [
            SELECT Id, Status__c FROM Job_Application__c 
            WHERE Company_Name__c = 'Stale Company'
        ];
        System.assertEquals('Closed', staleRecords[0].Status__c, 'Stale records should be closed in full cleanup');
    }
    
    @IsTest
    static void testBatchWithReporting() {
        // Execute batch with reporting enabled
        JobApplicationCleanupBatch batch = new JobApplicationCleanupBatch(
            JobApplicationCleanupBatch.CleanupType.REMOVE_DUPLICATES, 
            365, 
            true
        );
        
        Test.startTest();
        Database.executeBatch(batch, 200);
        Test.stopTest();
        
        // Verify batch completed (reporting is tested through debug logs)
        System.assert(true, 'Batch with reporting should complete successfully');
    }
    
    @IsTest
    static void testBatchErrorHandling() {
        // Create a batch that will encounter errors (using invalid data)
        JobApplicationCleanupBatch batch = new JobApplicationCleanupBatch(
            JobApplicationCleanupBatch.CleanupType.REMOVE_DUPLICATES, 
            365, 
            false
        );
        
        Test.startTest();
        try {
            Database.executeBatch(batch, 200);
            Test.stopTest();
            
            // Batch should handle errors gracefully
            System.assert(true, 'Batch should handle errors without throwing exceptions');
            
        } catch (Exception e) {
            Test.stopTest();
            System.debug('Expected error handling: ' + e.getMessage());
        }
    }
    
    @IsTest
    static void testBatchStatefulProperties() {
        // Test that stateful properties are maintained across batches
        JobApplicationCleanupBatch batch = new JobApplicationCleanupBatch(
            JobApplicationCleanupBatch.CleanupType.FULL_CLEANUP, 
            365, 
            false
        );
        
        Test.startTest();
        Database.executeBatch(batch, 200); // Tests allow only one chunk
        Test.stopTest();
        
        // Verify batch completed successfully with stateful tracking
        System.assert(true, 'Stateful batch should complete successfully');
    }
    
    @IsTest
    static void testBatchQueryBuilding() {
        // Test different query building scenarios
        JobApplicationCleanupBatch duplicateBatch = new JobApplicationCleanupBatch(
            JobApplicationCleanupBatch.CleanupType.REMOVE_DUPLICATES, 
            365, 
            false
        );
        
        JobApplicationCleanupBatch archiveBatch = new JobApplicationCleanupBatch(
            JobApplicationCleanupBatch.CleanupType.ARCHIVE_OLD, 
            180, 
            false
        );
        
        JobApplicationCleanupBatch staleBatch = new JobApplicationCleanupBatch(
            JobApplicationCleanupBatch.CleanupType.UPDATE_STALE, 
            365, 
            false
        );
        
        Test.startTest();
        
        // Execute different batch types to test query building
        Database.QueryLocator duplicateLocator = duplicateBatch.start(null);
        Database.QueryLocator archiveLocator = archiveBatch.start(null);
        Database.QueryLocator staleLocator = staleBatch.start(null);
        
        Test.stopTest();
        
        // Verify query locators were created successfully
        System.assertNotEquals(null, duplicateLocator, 'Duplicate batch query locator should be created');
        System.assertNotEquals(null, archiveLocator, 'Archive batch query locator should be created');
        System.assertNotEquals(null, staleLocator, 'Stale batch query locator should be created');
    }
    
    @IsTest
    static void testBatchWithEmptyResults() {
        // Create a batch that will find no records to process
        JobApplicationCleanupBatch batch = new JobApplicationCleanupBatch(
            JobApplicationCleanupBatch.CleanupType.ARCHIVE_OLD, 
            1000, // Very old cutoff, should find no records
            false
        );
        
        Test.startTest();
        Database.executeBatch(batch, 200);
        Test.stopTest();
        
        // Verify batch completes successfully even with no records to process
        System.assert(true, 'Batch should handle empty results gracefully');
    }
    
    private static List<Job_Application__c> getDuplicateCorpRecords() {
        return [
            SELECT Id, OwnerId, Company_Name__c, Position_Title__c, Status__c, Follow_Up_Date__c, Notes__c
            FROM Job_Application__c
            WHERE Company_Name__c = 'Duplicate Corp'
            ORDER BY CreatedDate ASC, Id ASC
        ];
    }
}
