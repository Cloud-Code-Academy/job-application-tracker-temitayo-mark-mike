/**
 * @description Tests that saved take-home pay uses the same rates as the Salary Calculator
 */
@isTest
private inherited sharing class SalaryCalculationServiceTest {
    
    @isTest
    static void matchesTheActiveTaxConfiguration() {
        Map<String, Object> config = TaxConfigurationService.getActiveTaxConfiguration();
        Decimal wageBase = Decimal.valueOf(String.valueOf(config.get('socialSecurityWageBase')));
        Decimal deduction = Decimal.valueOf(String.valueOf(config.get('standardDeduction')));
        
        System.assertEquals(
            SalaryCalculationService.calculateSocialSecurityTax(wageBase),
            SalaryCalculationService.calculateSocialSecurityTax(wageBase + 50000),
            'Social Security tax should stop at the configured wage base'
        );
        System.assertEquals(0, SalaryCalculationService.calculateFederalIncomeTax(deduction),
            'Income up to the configured standard deduction should not be taxed');
        System.assertEquals(100.00, SalaryCalculationService.calculateFederalIncomeTax(deduction + 1000),
            'The first bracket should be taxed at 10%');
    }
    
    @isTest
    static void savedRecordMatchesCalculator() {
        Job_Application__c application = TestDataFactory.createJobApplication('Acme', 'Developer', 'Applied', 120000, true);
        
        Test.startTest();
        Map<String, Decimal> breakdown = SalaryCalculationService.calculateSalaryBreakdown(120000);
        Test.stopTest();
        
        Job_Application__c saved = [
            SELECT Federal_Tax__c, Take_Home_Pay_Yearly__c
            FROM Job_Application__c
            WHERE Id = :application.Id
        ];
        System.assertEquals(breakdown.get('federalTax'), saved.Federal_Tax__c.setScale(2), 'Federal tax should match');
        System.assertEquals(breakdown.get('takeHomeYearly'), saved.Take_Home_Pay_Yearly__c.setScale(2), 'Take-home pay should match');
    }
    
    @isTest
    static void handlesMissingSalary() {
        System.assertEquals(0, SalaryCalculationService.calculateFederalIncomeTax(null), 'Null income has no tax');
        System.assertEquals(0, SalaryCalculationService.calculateSalaryBreakdown(null).get('totalTax'), 'Null salary has no tax');
    }
}
