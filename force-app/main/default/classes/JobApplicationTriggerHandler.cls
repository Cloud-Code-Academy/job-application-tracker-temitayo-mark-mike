/**
 * @description Handler class for Job Application trigger
 * Manages all automation logic for Job Application records
 * @author Temitayo Oluwalade
 * @date 2024
 */
public with sharing class JobApplicationTriggerHandler {
    
    /**
     * @description Handles before insert logic
     * @param newRecords List of new Job Application records
     */
    public void beforeInsert(List<Job_Application__c> newRecords) {
        System.debug('JobApplicationTriggerHandler.beforeInsert: Processing ' + newRecords.size() + ' records');
        
        // Calculate take-home pay for new records with salary
        SalaryCalculationService.calculateTakeHomePay(newRecords);
        System.debug('JobApplicationTriggerHandler.beforeInsert: Salary calculations completed');

        // Set primary contact if null
        ContactAssignmentService.assignPrimaryContact(newRecords);
        System.debug('JobApplicationTriggerHandler.beforeInsert: Contact assignment completed');
    }
    
    /**
     * @description Handles before update logic
     * @param newRecords List of updated Job Application records
     * @param oldMap Map of old Job Application records
     */
    public void beforeUpdate(List<Job_Application__c> newRecords, Map<Id, Job_Application__c> oldMap) {
        // Recalculate take-home pay if salary changed
        List<Job_Application__c> recordsWithSalaryChange = new List<Job_Application__c>();
        List<Job_Application__c> recordsNeedingContactAssignment = new List<Job_Application__c>();

        for (Job_Application__c newRecord : newRecords) {
            Job_Application__c oldRecord = oldMap.get(newRecord.Id);
            if (newRecord.Salary__c != oldRecord.Salary__c) {
                recordsWithSalaryChange.add(newRecord);
                if (newRecord.Salary__c == null) {
                    clearTakeHomePay(newRecord);
                }
            }

            // Check if primary contact assignment is needed
            if (newRecord.Primary_Contact__c == null) {
                recordsNeedingContactAssignment.add(newRecord);
            }
        }

        if (!recordsWithSalaryChange.isEmpty()) {
            SalaryCalculationService.calculateTakeHomePay(recordsWithSalaryChange);
        }

        // Assign primary contacts where needed
        if (!recordsNeedingContactAssignment.isEmpty()) {
            ContactAssignmentService.assignPrimaryContact(recordsNeedingContactAssignment);
        }
    }
    
    /**
     * @description Removes estimates that no longer have a salary behind them
     * @param jobApp Job Application whose salary was cleared
     */
    private void clearTakeHomePay(Job_Application__c jobApp) {
        jobApp.Federal_Tax__c = null;
        jobApp.Social_Security_Tax__c = null;
        jobApp.Medicare_Tax__c = null;
        jobApp.Take_Home_Pay_Yearly__c = null;
        jobApp.Take_Home_Pay_Monthly__c = null;
    }

    /**
     * @description Handles after insert logic
     * @param newRecords List of new Job Application records
     */
    public void afterInsert(List<Job_Application__c> newRecords) {
        System.debug('JobApplicationTriggerHandler.afterInsert: Processing ' + newRecords.size() + ' records');
        
        // Create tasks for new job applications
        TaskCreationService.createTasksForStatusChange(newRecords, null);
        System.debug('JobApplicationTriggerHandler.afterInsert: Task creation completed');
    }
    
    /**
     * @description Handles after update logic
     * @param newRecords List of updated Job Application records
     * @param oldMap Map of old Job Application records
     */
    public void afterUpdate(List<Job_Application__c> newRecords, Map<Id, Job_Application__c> oldMap) {
        // Track records with status changes
        List<Job_Application__c> recordsWithStatusChange = new List<Job_Application__c>();

        for (Job_Application__c newRecord : newRecords) {
            Job_Application__c oldRecord = oldMap.get(newRecord.Id);

            // Check for status changes
            if (newRecord.Status__c != oldRecord.Status__c) {
                recordsWithStatusChange.add(newRecord);
            }
        }

        // Create tasks for status changes
        if (!recordsWithStatusChange.isEmpty()) {
            TaskCreationService.createTasksForStatusChange(recordsWithStatusChange, oldMap);
        }
    }
}