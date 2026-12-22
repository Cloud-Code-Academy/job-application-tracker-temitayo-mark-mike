/**
 * @description Verifies salary maths against the active tax configuration
 */
@IsTest
private inherited sharing class TaxRatesAgreementTest {

    @IsTest
    static void breakdownMatchesActiveConfiguration() {
        Map<String, Object> config = TaxConfigurationService.getActiveTaxConfiguration();
        Decimal wageBase = Decimal.valueOf(String.valueOf(config.get('socialSecurityWageBase')));
        Decimal ssRate = Decimal.valueOf(String.valueOf(config.get('socialSecurityRate')));

        Test.startTest();
        Map<String, Decimal> result = SalaryCalculationService.calculateSalaryBreakdown(wageBase + 100000);
        Test.stopTest();

        System.assertEquals((wageBase * ssRate).setScale(2), result.get('socialSecurityTax'),
            'Social Security should stop at the configured wage base');
        System.assertEquals(wageBase + 100000 - result.get('totalTax'), result.get('takeHomeYearly'),
            'Take-home should be gross less total tax');
    }

    @IsTest
    static void incomeBelowStandardDeductionOwesNoFederalTax() {
        Decimal deduction = Decimal.valueOf(String.valueOf(
            TaxConfigurationService.getActiveTaxConfiguration().get('standardDeduction')));

        System.assertEquals(0, SalaryCalculationService.calculateFederalIncomeTax(deduction));
        System.assertEquals(100, SalaryCalculationService.calculateFederalIncomeTax(deduction + 1000),
            'The first bracket is taxed at 10%');
    }

    @IsTest
    static void savedRecordMatchesBreakdown() {
        Job_Application__c app = TestDataFactory.createJobApplication(true);

        Job_Application__c saved = [
            SELECT Salary__c, Federal_Tax__c, Take_Home_Pay_Yearly__c FROM Job_Application__c WHERE Id = :app.Id
        ];
        Map<String, Decimal> breakdown = SalaryCalculationService.calculateSalaryBreakdown(saved.Salary__c);

        System.assertEquals(breakdown.get('federalTax'), saved.Federal_Tax__c);
        System.assertEquals(breakdown.get('takeHomeYearly'), saved.Take_Home_Pay_Yearly__c);
    }
}
