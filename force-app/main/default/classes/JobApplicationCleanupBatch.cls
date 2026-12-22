/**
 * @description Batch class for cleaning up and maintaining Job Application records
 * @author Learning Journey
 * @date 2025-01-08
 */
public inherited sharing class JobApplicationCleanupBatch implements Database.Batchable<SObject>, Database.Stateful {
    
    // Batch configuration
    public enum CleanupType { REMOVE_DUPLICATES, ARCHIVE_OLD, UPDATE_STALE, FULL_CLEANUP }
    
    private CleanupType operation;
    private Integer daysOld;
    private Boolean sendReport;
    
    // Stateful properties to track progress
    private Integer totalRecordsProcessed = 0;
    private Integer recordsUpdated = 0;
    private Integer recordsDeleted = 0;
    private Integer duplicatesFound = 0;
    private List<String> errors = new List<String>();
    private DateTime batchStartTime;
    
    // Applications already seen in earlier chunks, so duplicates are found across the whole run
    private Set<String> seenApplications = new Set<String>();
    
    private static final Integer STALE_AFTER_DAYS = 30;
    private static final Set<String> FINISHED_STATUSES = new Set<String>{ 'Accepted', 'Closed' };
    
    /**
     * @description Constructor with cleanup type
     * @param operation Type of cleanup to perform
     * @param daysOld Number of days old for archive operations
     * @param sendReport Whether to send completion report
     */
    public JobApplicationCleanupBatch(CleanupType operation, Integer daysOld, Boolean sendReport) {
        this.operation = operation;
        this.daysOld = daysOld != null ? daysOld : 365; // Default to 1 year
        this.sendReport = sendReport != null ? sendReport : true;
        this.batchStartTime = DateTime.now();
    }
    
    /**
     * @description Default constructor for full cleanup
     */
    public JobApplicationCleanupBatch() {
        this(CleanupType.FULL_CLEANUP, 365, true);
    }
    
    /**
     * @description Start method - defines the scope of records to process
     * @param context Batch context
     * @return Database.QueryLocator for the records to process
     */
    public Database.QueryLocator start(Database.BatchableContext context) {
        System.debug('JobApplicationCleanupBatch started with type: ' + operation);
        
        String query = buildQuery();
        System.debug('Batch query: ' + query);
        
        return Database.getQueryLocator(query);
    }
    
    /**
     * @description Execute method - processes each batch of records
     * @param context Batch context
     * @param scope List of records to process in this batch
     */
    public void execute(Database.BatchableContext context, List<Job_Application__c> scope) {
        System.debug('Processing batch of ' + scope.size() + ' records');
        
        try {
            switch on operation {
                when REMOVE_DUPLICATES {
                    processDuplicates(scope);
                }
                when ARCHIVE_OLD {
                    processArchiving(scope);
                }
                when UPDATE_STALE {
                    processStaleRecords(scope);
                }
                when FULL_CLEANUP {
                    processFullCleanup(scope);
                }
            }
            
            totalRecordsProcessed += scope.size();
            
        } catch (Exception e) {
            String errorMsg = 'Error processing batch: ' + e.getMessage();
            errors.add(errorMsg);
            System.debug(LoggingLevel.ERROR, errorMsg);
            System.debug(LoggingLevel.ERROR, 'Stack trace: ' + e.getStackTraceString());
        }
    }
    
    /**
     * @description Finish method - called when all batches are complete
     * @param context Batch context
     */
    public void finish(Database.BatchableContext context) {
        DateTime batchEndTime = DateTime.now();
        Long processingTime = batchEndTime.getTime() - batchStartTime.getTime();
        
        System.debug('JobApplicationCleanupBatch completed');
        System.debug('Total records processed: ' + totalRecordsProcessed);
        System.debug('Records updated: ' + recordsUpdated);
        System.debug('Records deleted: ' + recordsDeleted);
        System.debug('Duplicates found: ' + duplicatesFound);
        System.debug('Processing time: ' + processingTime + 'ms');
        System.debug('Errors encountered: ' + errors.size());
        
        if (sendReport) {
            sendCompletionReport(context, processingTime);
        }
        
        // Chain next cleanup type if doing full cleanup
        if (operation == CleanupType.FULL_CLEANUP) {
            scheduleNextCleanupPhase();
        }
    }
    
    /**
     * @description Build SOQL query based on cleanup type
     * @return SOQL query string
     */
    private String buildQuery() {
        String baseQuery = 'SELECT Id, OwnerId, Company_Name__c, Position_Title__c, Status__c, ' +
                          'Application_Date__c, Follow_Up_Date__c, CreatedDate, Notes__c ' +
                          'FROM Job_Application__c ';
        String notFinished = 'Status__c NOT IN (\'Accepted\', \'Closed\') ';
        String whereClause = '';
        
        // String.valueOf gives the yyyy-MM-dd that SOQL needs; Date.format() is locale-specific
        switch on operation {
            when REMOVE_DUPLICATES {
                whereClause = 'WHERE Company_Name__c != null AND Position_Title__c != null ';
            }
            when ARCHIVE_OLD {
                whereClause = 'WHERE Application_Date__c < ' + String.valueOf(Date.today().addDays(-daysOld)) +
                              ' AND ' + notFinished;
            }
            when UPDATE_STALE {
                whereClause = 'WHERE Follow_Up_Date__c <= ' + String.valueOf(getStaleCutoff()) +
                              ' AND ' + notFinished;
            }
            when FULL_CLEANUP {
                whereClause = 'WHERE Id != null ';
            }
        }
        
        // Oldest first: the duplicate check keeps the first record it sees
        return baseQuery + whereClause + 'ORDER BY CreatedDate ASC, Id ASC';
    }
    
    private static Date getStaleCutoff() {
        return Date.today().addDays(-STALE_AFTER_DAYS);
    }
    
    /**
     * @description Deletes duplicates, keeping the oldest. Records are duplicates only when owner,
     * company, position and status all match: two people may apply for the same job, and an
     * application that has moved on to another stage holds history worth keeping.
     * @param scope Records to check for duplicates
     * @return The records that were not duplicates
     */
    private List<Job_Application__c> processDuplicates(List<Job_Application__c> scope) {
        List<Job_Application__c> recordsToKeep = new List<Job_Application__c>();
        List<Job_Application__c> recordsToDelete = new List<Job_Application__c>();
        
        for (Job_Application__c jobApp : scope) {
            String key = String.join(new List<Object>{
                jobApp.OwnerId, jobApp.Company_Name__c, jobApp.Position_Title__c, jobApp.Status__c
            }, '|').toLowerCase();
            
            if (seenApplications.add(key)) {
                recordsToKeep.add(jobApp);
            } else {
                recordsToDelete.add(jobApp);
            }
        }
        
        duplicatesFound += recordsToDelete.size();
        
        for (Database.DeleteResult result : Database.delete(recordsToDelete, false)) {
            if (result.isSuccess()) {
                recordsDeleted++;
            } else {
                errors.add('Error deleting duplicate: ' + result.getErrors()[0].getMessage());
            }
        }
        
        return recordsToKeep;
    }
    
    /**
     * @description Closes applications older than the configured age
     * @param scope Records to archive
     */
    private void processArchiving(List<Job_Application__c> scope) {
        closeApplications(scope, 'ARCHIVED', 'closed by an automated process: older than ' + daysOld + ' days');
    }
    
    /**
     * @description Closes applications whose follow-up date passed 30 or more days ago
     * @param scope Records to check
     */
    private void processStaleRecords(List<Job_Application__c> scope) {
        List<Job_Application__c> staleApplications = new List<Job_Application__c>();
        
        for (Job_Application__c jobApp : scope) {
            if (jobApp.Follow_Up_Date__c != null &&
                jobApp.Follow_Up_Date__c <= getStaleCutoff() &&
                !FINISHED_STATUSES.contains(jobApp.Status__c)) {
                staleApplications.add(jobApp);
            }
        }
        
        closeApplications(staleApplications, 'STALE',
            'closed by an automated process: no follow-up for ' + STALE_AFTER_DAYS + ' days');
    }
    
    /**
     * @description Sets the status to Closed and records the reason in the notes
     */
    private void closeApplications(List<Job_Application__c> jobApps, String label, String reason) {
        List<Job_Application__c> recordsToUpdate = new List<Job_Application__c>();
        Integer maxLength = Job_Application__c.Notes__c.getDescribe().getLength();
        
        for (Job_Application__c jobApp : jobApps) {
            String note = label + ' ' + DateTime.now().format() + ' - ' + reason;
            String notes = String.isBlank(jobApp.Notes__c) ? note : note + '\n\n' + jobApp.Notes__c;
            recordsToUpdate.add(new Job_Application__c(
                Id = jobApp.Id,
                Status__c = 'Closed',
                Notes__c = notes.left(maxLength)
            ));
        }
        
        for (Database.SaveResult result : Database.update(recordsToUpdate, false)) {
            if (result.isSuccess()) {
                recordsUpdated++;
            } else {
                errors.add('Error closing application: ' + result.getErrors()[0].getMessage());
            }
        }
    }
    
    /**
     * @description Process full cleanup (combination of all cleanup types)
     * @param scope Records to process
     */
    private void processFullCleanup(List<Job_Application__c> scope) {
        // Deleted duplicates must not reach the stale check
        processStaleRecords(processDuplicates(scope));
        
        // Note: Archiving is handled separately to avoid conflicts
    }
    
    /**
     * @description Send completion report via email or platform event
     * @param context Batch context
     * @param processingTime Total processing time in milliseconds
     */
    private void sendCompletionReport(Database.BatchableContext context, Long processingTime) {
        try {
            // Create completion report
            String reportSubject = 'Job Application Cleanup Batch Completed - ' + operation;
            String reportBody = buildReportBody(context, processingTime);
            
            // In a real implementation, you would send an email or create a platform event
            System.debug('=== BATCH COMPLETION REPORT ===');
            System.debug('Subject: ' + reportSubject);
            System.debug('Body: ' + reportBody);
            
            // Create a custom object record to track batch execution
            // This would be a custom object like Batch_Execution_Log__c
            
        } catch (Exception e) {
            System.debug(LoggingLevel.ERROR, 'Error sending completion report: ' + e.getMessage());
        }
    }
    
    /**
     * @description Build detailed report body
     * @param context Batch context
     * @param processingTime Processing time in milliseconds
     * @return Formatted report body
     */
    private String buildReportBody(Database.BatchableContext context, Long processingTime) {
        String report = 'Job Application Cleanup Batch Results\n\n';
        report += 'Batch Job ID: ' + context.getJobId() + '\n';
        report += 'Cleanup Type: ' + operation + '\n';
        report += 'Start Time: ' + batchStartTime.format() + '\n';
        report += 'End Time: ' + DateTime.now().format() + '\n';
        report += 'Processing Time: ' + (processingTime / 1000) + ' seconds\n\n';
        
        report += 'RESULTS:\n';
        report += '- Total Records Processed: ' + totalRecordsProcessed + '\n';
        report += '- Records Updated: ' + recordsUpdated + '\n';
        report += '- Records Deleted: ' + recordsDeleted + '\n';
        report += '- Duplicates Found: ' + duplicatesFound + '\n';
        report += '- Errors Encountered: ' + errors.size() + '\n\n';
        
        if (!errors.isEmpty()) {
            report += 'ERRORS:\n';
            for (String error : errors) {
                report += '- ' + error + '\n';
            }
        }
        
        return report;
    }
    
    /**
     * @description Schedule next phase of cleanup if doing full cleanup
     */
    private void scheduleNextCleanupPhase() {
        // In a full cleanup, we might want to run archiving as a separate batch
        // to avoid conflicts with the duplicate removal and updates
        
        System.debug('Scheduling archiving phase of full cleanup...');
        
        // Schedule archiving batch to run in 5 minutes
        DateTime scheduleTime = DateTime.now().addMinutes(5);
        String cronExpression = scheduleTime.format('s m H d M ? yyyy');
        
        try {
            JobApplicationCleanupScheduler scheduler = new JobApplicationCleanupScheduler(
                CleanupType.ARCHIVE_OLD, daysOld, true
            );
            System.schedule('Job App Cleanup - Archive Phase', cronExpression, scheduler);
            
            System.debug('Archiving phase scheduled for: ' + scheduleTime.format());
        } catch (Exception e) {
            errors.add('Error scheduling next cleanup phase: ' + e.getMessage());
        }
    }
}
