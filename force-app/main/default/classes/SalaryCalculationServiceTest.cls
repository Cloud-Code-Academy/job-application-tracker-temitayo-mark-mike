/**
 * @description Tests that saved records use the same tax rules as the salary calculator
 */
@IsTest
private class SalaryCalculationServiceTest {

    private static final String BRACKETS_2025 =
        '[{"min":0,"max":11925,"rate":0.10},{"min":11925,"max":48475,"rate":0.12},' +
        '{"min":48475,"max":103350,"rate":0.22},{"min":103350,"max":197300,"rate":0.24},' +
        '{"min":197300,"max":250525,"rate":0.32},{"min":250525,"max":626350,"rate":0.35},' +
        '{"min":626350,"max":999999999,"rate":0.37}]';

    /** Fixed 2025 rules, so these tests still pass after an admin updates the metadata */
    private static void use2025Rules() {
        TaxConfigurationService.testConfigs = new List<Tax_Configuration__mdt>{
            new Tax_Configuration__mdt(
                Tax_Year__c = 2025,
                Standard_Deduction__c = 15000,
                Social_Security_Rate__c = 0.062,
                Social_Security_Wage_Base__c = 176100,
                Medicare_Rate__c = 0.0145,
                Tax_Brackets_JSON__c = BRACKETS_2025
            )
        };
    }

    @IsTest
    static void calculatesKnown2025Figures() {
        use2025Rules();

        Map<String, Decimal> result = SalaryCalculationService.calculateSalaryBreakdown(120000);

        System.assertEquals(18047.00, result.get('federalTax'), 'Federal tax');
        System.assertEquals(7440.00, result.get('socialSecurityTax'), 'Social Security');
        System.assertEquals(1740.00, result.get('medicareTax'), 'Medicare');
        System.assertEquals(92773.00, result.get('takeHomeYearly'), 'Yearly take-home');
    }

    @IsTest
    static void capsSocialSecurityAtTheWageBase() {
        use2025Rules();

        System.assertEquals(10918.20, SalaryCalculationService.calculateSocialSecurityTax(200000), 'Capped at 176,100');
    }

    @IsTest
    static void incomeBelowTheDeductionOwesNoFederalTax() {
        use2025Rules();

        System.assertEquals(0, SalaryCalculationService.calculateFederalIncomeTax(15000), 'Fully covered by the deduction');
        System.assertEquals(0, SalaryCalculationService.calculateFederalIncomeTax(null), 'No income');
    }

    @IsTest
    static void savedRecordUsesTheCalculatorConfiguration() {
        Map<String, Object> config = TaxConfigurationService.getActiveTaxConfiguration();
        Decimal wageBase = Decimal.valueOf(String.valueOf(config.get('socialSecurityWageBase')));
        Decimal rate = Decimal.valueOf(String.valueOf(config.get('socialSecurityRate')));
        Map<String, Decimal> expected = SalaryCalculationService.calculateSalaryBreakdown(400000);

        Job_Application__c jobApp = TestDataFactory.createJobApplication(null, null, 'Saved', 400000, false);
        Test.startTest();
        insert jobApp;
        Test.stopTest();

        jobApp = [
            SELECT Social_Security_Tax__c, Take_Home_Pay_Yearly__c
            FROM Job_Application__c
            WHERE Id = :jobApp.Id
        ];
        System.assertEquals((wageBase * rate).setScale(2, RoundingMode.HALF_UP), jobApp.Social_Security_Tax__c, 'Record should use the configured cap');
        System.assertEquals(expected.get('takeHomeYearly'), jobApp.Take_Home_Pay_Yearly__c, 'Record and breakdown should agree');
    }

    @IsTest
    static void bulkCalculationLoadsTheRulesOnce() {
        List<Job_Application__c> jobApps = TestDataFactory.createJobApplications(200, 'Saved', false);

        Test.startTest();
        SalaryCalculationService.calculateTakeHomePay(jobApps);
        System.assert(Limits.getQueries() <= 1, 'Tax rules should be queried at most once');
        Test.stopTest();

        System.assertNotEquals(null, jobApps[199].Take_Home_Pay_Yearly__c, 'Every record should be calculated');
    }
}
