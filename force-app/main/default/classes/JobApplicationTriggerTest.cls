/**
 * @description Test class for Job Application trigger and related services
 * @author Temitayo Oluwalade
 * @date 2024
 */
@isTest
public inherited sharing class JobApplicationTriggerTest {
    
    // 2025 values, matching Tax_Configuration.Tax_Year_2025 and the LWC Jest test
    private static final String BRACKETS_2025 =
        '[{"min":0,"max":11925,"rate":0.10},{"min":11925,"max":48475,"rate":0.12},' +
        '{"min":48475,"max":103350,"rate":0.22},{"min":103350,"max":197300,"rate":0.24},' +
        '{"min":197300,"max":250525,"rate":0.32},{"min":250525,"max":626350,"rate":0.35},' +
        '{"min":626350,"max":999999999,"rate":0.37}]';
    
    /**
     * @description Pins the tax configuration so exact amounts do not depend on org data
     */
    private static void useTaxConfiguration(Decimal deduction, Decimal wageBase, String bracketsJson) {
        TaxConfigurationService.testConfigs = new List<Tax_Configuration__mdt>{
            new Tax_Configuration__mdt(
                Tax_Year__c = 2025,
                Standard_Deduction__c = deduction,
                Social_Security_Rate__c = 0.062,
                Social_Security_Wage_Base__c = wageBase,
                Medicare_Rate__c = 0.0145,
                Tax_Brackets_JSON__c = bracketsJson
            )
        };
    }
    
    private static Job_Application__c buildJobApplication(Decimal salary) {
        return new Job_Application__c(
            Company_Name__c = 'Test Company Inc',
            Position_Title__c = 'Software Developer',
            Status__c = 'Saved',
            Salary__c = salary
        );
    }
    
    /**
     * @description Test data setup method
     */
    @TestSetup
    static void setupTestData() {
        // Create test account
        Account testAccount = new Account(
            Name = 'Test Company Inc'
        );
        insert testAccount;
        
        // Create test contact
        Contact testContact = new Contact(
            FirstName = 'John',
            LastName = 'Doe',
            Email = 'john.doe@testcompany.com',
            AccountId = testAccount.Id
        );
        insert testContact;
    }
    
    /**
     * @description Test task creation on job application insert
     */
    @isTest
    static void testTaskCreationOnInsert() {
        // Test data
        Job_Application__c jobApp = new Job_Application__c(
            Company_Name__c = 'Test Company Inc',
            Position_Title__c = 'Software Developer',
            Status__c = 'Saved',
            Salary__c = 75000
        );
        
        Test.startTest();
        insert jobApp;
        Test.stopTest();
        
        // Verify tasks were created
        List<Task> createdTasks = [
            SELECT Id, Subject, WhatId, Priority, Status
            FROM Task
            WHERE WhatId = :jobApp.Id
        ];
        
        System.assert(!createdTasks.isEmpty(), 'Tasks should be created for new job application');
        System.assertEquals(3, createdTasks.size(), 'Should create 3 tasks for Saved status');
        
        // Verify task details
        Boolean foundAlignmentTask = false;
        for (Task t : createdTasks) {
            if (t.Subject.contains('job description aligns')) {
                foundAlignmentTask = true;
                System.assertEquals('High', t.Priority, 'Alignment task should have High priority');
            }
        }
        System.assert(foundAlignmentTask, 'Should create alignment check task');
    }
    
    /**
     * @description Test task creation on status change
     */
    @isTest
    static void testTaskCreationOnStatusChange() {
        // Create job application
        Job_Application__c jobApp = new Job_Application__c(
            Company_Name__c = 'Test Company Inc',
            Position_Title__c = 'Software Developer',
            Status__c = 'Saved',
            Salary__c = 75000
        );
        insert jobApp;
        
        // Delete initial tasks to test status change
        delete [SELECT Id FROM Task WHERE WhatId = :jobApp.Id];
        
        Test.startTest();
        // Change status to Applying
        jobApp.Status__c = 'Applying';
        update jobApp;
        Test.stopTest();
        
        // Verify new tasks were created
        List<Task> createdTasks = [
            SELECT Id, Subject, WhatId, Priority
            FROM Task
            WHERE WhatId = :jobApp.Id
        ];
        
        System.assert(!createdTasks.isEmpty(), 'Tasks should be created for status change');
        System.assertEquals(5, createdTasks.size(), 'Should create 5 tasks for Applying status');
        
        // Verify specific task exists
        Boolean foundResearchTask = false;
        for (Task t : createdTasks) {
            if (t.Subject.contains('Find and research someone')) {
                foundResearchTask = true;
            }
        }
        System.assert(foundResearchTask, 'Should create research task for Applying status');
    }
    
    /**
     * @description Test salary calculation on insert
     */
    @isTest
    static void testSalaryCalculationOnInsert() {
        useTaxConfiguration(15000, 176100, BRACKETS_2025);
        Job_Application__c jobApp = new Job_Application__c(
            Company_Name__c = 'Test Company Inc',
            Position_Title__c = 'Software Developer',
            Status__c = 'Saved',
            Salary__c = 100000
        );
        
        Test.startTest();
        insert jobApp;
        Test.stopTest();
        
        // Retrieve updated record
        Job_Application__c updatedJobApp = [
            SELECT Id, Salary__c, Federal_Tax__c, Social_Security_Tax__c, 
                   Medicare_Tax__c, Take_Home_Pay_Yearly__c, Take_Home_Pay_Monthly__c
            FROM Job_Application__c
            WHERE Id = :jobApp.Id
        ];
        
        // Verify calculations against the 2025 configuration
        System.assertEquals(13614.00, updatedJobApp.Federal_Tax__c, 'Federal tax should use 2025 brackets and deduction');
        System.assertEquals(6200.00, updatedJobApp.Social_Security_Tax__c, 'Social Security tax should be 6.2%');
        System.assertEquals(1450.00, updatedJobApp.Medicare_Tax__c, 'Medicare tax should be 1.45%');
        System.assertEquals(78736.00, updatedJobApp.Take_Home_Pay_Yearly__c, 'Yearly take-home pay should match');
        System.assertEquals(6561.33, updatedJobApp.Take_Home_Pay_Monthly__c, 'Monthly take-home pay should match');
        
        // Verify take-home pay is less than gross salary
        System.assert(updatedJobApp.Take_Home_Pay_Yearly__c < updatedJobApp.Salary__c, 
                     'Take-home pay should be less than gross salary');
    }
    
    /**
     * @description Test salary calculation on update
     */
    @isTest
    static void testSalaryCalculationOnUpdate() {
        useTaxConfiguration(15000, 176100, BRACKETS_2025);
        Job_Application__c jobApp = new Job_Application__c(
            Company_Name__c = 'Test Company Inc',
            Position_Title__c = 'Software Developer',
            Status__c = 'Saved',
            Salary__c = 75000
        );
        insert jobApp;
        
        Test.startTest();
        // Update salary
        jobApp.Salary__c = 85000;
        update jobApp;
        Test.stopTest();
        
        // Retrieve updated record
        Job_Application__c updatedJobApp = [
            SELECT Id, Salary__c, Take_Home_Pay_Yearly__c
            FROM Job_Application__c
            WHERE Id = :jobApp.Id
        ];
        
        // Verify calculations were updated
        System.assertEquals(68183.50, updatedJobApp.Take_Home_Pay_Yearly__c, 
                              'Take-home pay should be recalculated from the new salary');
    }
    
    /**
     * @description Test bulk processing
     */
    @isTest
    static void testBulkProcessing() {
        List<Job_Application__c> jobApps = new List<Job_Application__c>();
        
        for (Integer i = 0; i < 200; i++) {
            jobApps.add(new Job_Application__c(
                Company_Name__c = 'Test Company ' + i,
                Position_Title__c = 'Developer ' + i,
                Status__c = 'Saved',
                Salary__c = 75000 + (i * 1000)
            ));
        }
        
        Test.startTest();
        insert jobApps;
        Test.stopTest();
        
        // Verify all records were processed
        List<Task> allTasks = [SELECT Id FROM Task WHERE WhatId IN :jobApps];
        System.assertEquals(600, allTasks.size(), 'Should create 3 tasks per job application (200 * 3)');
        
        // Verify salary calculations
        List<Job_Application__c> updatedJobApps = [
            SELECT Id, Take_Home_Pay_Yearly__c
            FROM Job_Application__c
            WHERE Id IN :jobApps
            AND Take_Home_Pay_Yearly__c != null
        ];
        System.assertEquals(200, updatedJobApps.size(), 'All job applications should have calculated take-home pay');
    }

    /**
     * @description Test the new LWC-specific salary breakdown method
     */
    @isTest
    static void testSalaryBreakdownForLWC() {
        useTaxConfiguration(15000, 176100, BRACKETS_2025);
        Test.startTest();

        // Test with valid salary
        Map<String, Decimal> result = SalaryCalculationService.calculateSalaryBreakdown(100000);

        Test.stopTest();

        // Verify all expected keys are present
        System.assert(result.containsKey('federalTax'), 'Should contain federal tax');
        System.assert(result.containsKey('socialSecurityTax'), 'Should contain social security tax');
        System.assert(result.containsKey('medicareTax'), 'Should contain medicare tax');
        System.assert(result.containsKey('totalTax'), 'Should contain total tax');
        System.assert(result.containsKey('takeHomeYearly'), 'Should contain yearly take-home');
        System.assert(result.containsKey('takeHomeMonthly'), 'Should contain monthly take-home');
        System.assert(result.containsKey('takeHomeBiWeekly'), 'Should contain bi-weekly take-home');
        System.assert(result.containsKey('takeHomeWeekly'), 'Should contain weekly take-home');

        // Verify calculations are reasonable
        System.assert(result.get('federalTax') > 0, 'Federal tax should be calculated');
        System.assert(result.get('socialSecurityTax') > 0, 'Social Security tax should be calculated');
        System.assert(result.get('medicareTax') > 0, 'Medicare tax should be calculated');
        System.assertEquals(78736.00, result.get('takeHomeYearly'), 'Take-home should use the 2025 configuration');
        // Check monthly calculation with proper decimal precision
        Decimal expectedMonthly = (result.get('takeHomeYearly') / 12).setScale(2);
        Decimal actualMonthly = result.get('takeHomeMonthly');
        System.assertEquals(expectedMonthly, actualMonthly, 'Monthly should be yearly/12 with proper rounding');

        // Test with zero salary
        Map<String, Decimal> zeroResult = SalaryCalculationService.calculateSalaryBreakdown(0);
        System.assertEquals(0, zeroResult.get('takeHomeYearly'), 'Zero salary should result in zero take-home');

        // Test with null salary
        Map<String, Decimal> nullResult = SalaryCalculationService.calculateSalaryBreakdown(null);
        System.assertEquals(0, nullResult.get('takeHomeYearly'), 'Null salary should result in zero take-home');
    }

    /**
     * @description Saved records and the salaryCalculator LWC must give the same answer.
     *              The same salaries and amounts are asserted against the real LWC in
     *              salaryCalculator/__tests__/salaryCalculatorTaxAgreement.test.js:
     *              change both together.
     */
    @isTest
    static void testTriggerAgreesWithSalaryCalculator() {
        useTaxConfiguration(15000, 176100, BRACKETS_2025);

        // 75010 lands on half a cent of Medicare tax; 200000 is above the wage base
        Map<Decimal, Decimal> takeHomeBySalary = new Map<Decimal, Decimal>{
            75010.00 => 61155.53,
            100000.00 => 78736.00,
            120000.00 => 92773.00,
            200000.00 => 148934.80
        };
        List<Job_Application__c> jobApps = new List<Job_Application__c>();
        for (Decimal salary : takeHomeBySalary.keySet()) {
            jobApps.add(buildJobApplication(salary));
        }

        Test.startTest();
        insert jobApps;
        Test.stopTest();

        for (Job_Application__c jobApp : [
            SELECT Salary__c, Take_Home_Pay_Yearly__c
            FROM Job_Application__c
            WHERE Id IN :jobApps
        ]) {
            Decimal expected;
            for (Decimal salary : takeHomeBySalary.keySet()) {
                if (salary == jobApp.Salary__c) {
                    expected = takeHomeBySalary.get(salary);
                }
            }
            System.assertEquals(expected, jobApp.Take_Home_Pay_Yearly__c,
                'Saved take-home should match the calculator at ' + jobApp.Salary__c);
            System.assertEquals(
                expected,
                SalaryCalculationService.calculateSalaryBreakdown(jobApp.Salary__c).get('takeHomeYearly'),
                'Server mode should match the calculator at ' + jobApp.Salary__c
            );
        }
    }

    /**
     * @description Changing the configuration record must change what the trigger saves
     */
    @isTest
    static void testTriggerUsesConfiguredValues() {
        useTaxConfiguration(20000, 50000, '[{"min":0,"max":999999999,"rate":0.10}]');
        Job_Application__c jobApp = buildJobApplication(100000);

        Test.startTest();
        insert jobApp;
        Test.stopTest();

        jobApp = [
            SELECT Federal_Tax__c, Social_Security_Tax__c
            FROM Job_Application__c
            WHERE Id = :jobApp.Id
        ];
        System.assertEquals(8000.00, jobApp.Federal_Tax__c, 'Should be 10% of 80000');
        System.assertEquals(3100.00, jobApp.Social_Security_Tax__c, 'Should cap at the configured wage base');
    }

    /**
     * @description Saving must still work, with the default rules, when there is no record
     */
    @isTest
    static void testTriggerFallsBackWithoutConfiguration() {
        TaxConfigurationService.testConfigs = new List<Tax_Configuration__mdt>();
        Job_Application__c jobApp = buildJobApplication(120000);

        Test.startTest();
        insert jobApp;
        Test.stopTest();

        jobApp = [SELECT Take_Home_Pay_Yearly__c FROM Job_Application__c WHERE Id = :jobApp.Id];
        System.assertEquals(92773.00, jobApp.Take_Home_Pay_Yearly__c, 'Should use the default 2025 rules');
    }

    /**
     * @description An unusable record must give the complete defaults, never a partial mix
     */
    @isTest
    static void testInvalidConfigurationFallsBackToDefaults() {
        List<String> invalidBrackets = new List<String>{
            null,
            'not json',
            '[]',
            '{}',
            '[{"min":0,"rate":0.10}]',
            '[{"min":100,"max":50,"rate":0.10}]',
            '[{"min":0,"max":100,"rate":"ten"}]'
        };

        Test.startTest();
        for (String bracketsJson : invalidBrackets) {
            useTaxConfiguration(99999, 176100, bracketsJson);
            assertDefaultConfiguration('Brackets: ' + bracketsJson);
        }
        useTaxConfiguration(null, 176100, BRACKETS_2025);
        assertDefaultConfiguration('Missing deduction');
        Test.stopTest();
    }

    private static void assertDefaultConfiguration(String scenario) {
        Map<String, Object> config = TaxConfigurationService.getActiveTaxConfiguration();
        System.assert(((String) config.get('source')).startsWith('Default'), scenario);
        System.assertEquals(15000, TaxConfigurationService.toDecimal(config.get('standardDeduction')), scenario);
        System.assertEquals(7, ((List<Object>) config.get('taxBrackets')).size(), scenario);
    }

    /**
     * @description The configuration is read once per transaction, not once per record
     */
    @isTest
    static void testConfigurationIsQueriedOnce() {
        List<Job_Application__c> jobApps = new List<Job_Application__c>();
        for (Integer i = 0; i < 200; i++) {
            jobApps.add(buildJobApplication(75000 + i));
        }

        Test.startTest();
        Integer queriesBefore = Limits.getQueries();
        SalaryCalculationService.calculateTakeHomePay(jobApps);
        SalaryCalculationService.calculateTakeHomePay(jobApps);
        Integer queriesUsed = Limits.getQueries() - queriesBefore;
        Test.stopTest();

        System.assert(queriesUsed <= 1, 'Expected at most 1 query for 200 records, used ' + queriesUsed);
        System.assertNotEquals(null, jobApps[199].Take_Home_Pay_Yearly__c, 'All records should be calculated');
    }
}