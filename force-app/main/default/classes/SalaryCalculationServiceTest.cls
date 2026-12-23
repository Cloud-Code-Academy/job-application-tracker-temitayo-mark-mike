/**
 * @description Tests for SalaryCalculationService and the tax rates it shares with the salary calculator
 */
@isTest
private class SalaryCalculationServiceTest {

    @isTest
    static void breakdownMatchesActiveRates() {
        TaxConfigurationService.TaxRates rates = TaxConfigurationService.getActiveRates();
        TaxConfigurationService.TaxBracket lowest = rates.brackets[0];
        Decimal salary = rates.standardDeduction + lowest.upperLimit;

        Map<String, Decimal> result = SalaryCalculationService.calculateSalaryBreakdown(salary);

        System.assertEquals((lowest.upperLimit * lowest.rate).setScale(2), result.get('federalTax'),
            'Income filling the first bracket is taxed only at the lowest rate');
        System.assertEquals(salary - result.get('totalTax'), result.get('takeHomeYearly'),
            'Take-home is gross minus all taxes');
    }

    @isTest
    static void socialSecurityStopsAtWageBase() {
        Decimal wageBase = TaxConfigurationService.getActiveRates().socialSecurityWageBase;
        System.assertEquals(
            SalaryCalculationService.calculateSocialSecurityTax(wageBase),
            SalaryCalculationService.calculateSocialSecurityTax(wageBase + 100000),
            'Income above the wage base is not taxed'
        );
    }

    @isTest
    static void removingSalaryClearsCalculatedFields() {
        Job_Application__c jobApp = TestDataFactory.createJobApplication(true);
        jobApp.Salary__c = null;
        update jobApp;

        jobApp = [SELECT Federal_Tax__c, Take_Home_Pay_Yearly__c FROM Job_Application__c WHERE Id = :jobApp.Id];
        System.assertEquals(null, jobApp.Federal_Tax__c, 'Stale tax should be cleared');
        System.assertEquals(null, jobApp.Take_Home_Pay_Yearly__c, 'Stale take-home pay should be cleared');
    }

    @isTest
    static void configurationForCalculatorHasAllRates() {
        Map<String, Object> config = TaxConfigurationService.getActiveTaxConfiguration();
        for (String key : new List<String>{
            'taxYear', 'standardDeduction', 'socialSecurityRate', 'socialSecurityWageBase', 'medicareRate', 'taxBrackets'
        }) {
            System.assertNotEquals(null, config.get(key), key + ' should be provided');
        }
    }
}
