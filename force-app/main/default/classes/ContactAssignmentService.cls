/**
 * @description Service class for assigning primary contacts to Job Applications
 * Implements business logic for automatic contact assignment
 * @author Temitayo Oluwalade
 * @date 2024
 */
public with sharing class ContactAssignmentService {

    /**
     * @description Assigns a primary contact to job applications that don't have one, using
     * the first contact of the Account whose name matches the company.
     * Works from the records passed in rather than re-querying them: in a before insert
     * trigger they have no Id yet. The caller saves the records; this does no DML.
     * @param jobApplications List of Job Application records
     */
    public static void assignPrimaryContact(List<Job_Application__c> jobApplications) {
        List<Job_Application__c> recordsNeedingContact = new List<Job_Application__c>();
        Set<String> companyNames = new Set<String>();

        for (Job_Application__c jobApp : jobApplications) {
            if (jobApp.Primary_Contact__c == null && String.isNotBlank(jobApp.Company_Name__c)) {
                recordsNeedingContact.add(jobApp);
                companyNames.add(jobApp.Company_Name__c.trim());
            }
        }

        if (recordsNeedingContact.isEmpty()) {
            return;
        }

        Map<String, Id> contactIdByCompany = getFirstContactByCompany(companyNames);

        for (Job_Application__c jobApp : recordsNeedingContact) {
            jobApp.Primary_Contact__c = contactIdByCompany.get(toKey(jobApp.Company_Name__c));
        }
    }

    /**
     * @description Finds the oldest contact for each company
     * @param companyNames Company names to match against Account names
     * @return Map of normalized company name to Contact Id
     */
    private static Map<String, Id> getFirstContactByCompany(Set<String> companyNames) {
        Map<String, Id> contactIdByCompany = new Map<String, Id>();

        for (Account acc : [
            SELECT Name, (SELECT Id FROM Contacts ORDER BY CreatedDate ASC, Id ASC LIMIT 1)
            FROM Account
            WHERE Name IN :companyNames
            ORDER BY CreatedDate ASC
        ]) {
            String key = toKey(acc.Name);
            if (!acc.Contacts.isEmpty() && !contactIdByCompany.containsKey(key)) {
                contactIdByCompany.put(key, acc.Contacts[0].Id);
            }
        }

        return contactIdByCompany;
    }

    /**
     * @description SOQL matches names case-insensitively but Map keys do not, so normalize
     */
    private static String toKey(String companyName) {
        return companyName.trim().toLowerCase();
    }
}
