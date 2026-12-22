/**
 * @description Tests that the calculator, trigger and server calculation share one set of rates
 */
@isTest
private inherited sharing class TaxConfigurationServiceTest {

    @isTest
    static void activeConfigurationIsComplete() {
        Map<String, Object> config = TaxConfigurationService.getActiveTaxConfiguration();
        for (String key : new List<String>{ 'taxYear', 'standardDeduction', 'socialSecurityRate',
            'socialSecurityWageBase', 'medicareRate', 'taxBrackets', 'source' }) {
            System.assertNotEquals(null, config.get(key), key + ' should be populated');
        }
    }

    @isTest
    static void calculatesWithConfiguredRates() {
        // Fixed rates keep this stable when an admin adds a new tax year
        SalaryCalculationService.rates = new SalaryCalculationService.TaxRates(new Map<String, Object>{
            'standardDeduction' => 10000,
            'socialSecurityRate' => 0.05,
            'socialSecurityWageBase' => 80000,
            'medicareRate' => 0.01,
            'taxBrackets' => JSON.deserializeUntyped(
                '[{"min":0,"max":50000,"rate":0.10},{"min":50000,"max":999999999,"rate":0.20}]')
        });

        Map<String, Decimal> result = SalaryCalculationService.calculateSalaryBreakdown(100000);

        System.assertEquals(13000, result.get('federalTax'), '50,000 at 10% plus 40,000 at 20%');
        System.assertEquals(4000, result.get('socialSecurityTax'), 'Capped at the wage base');
        System.assertEquals(1000, result.get('medicareTax'));
        System.assertEquals(82000, result.get('takeHomeYearly'));
    }
}
