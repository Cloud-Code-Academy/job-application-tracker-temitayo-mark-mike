/**
 * @description Service to read tax configuration from Custom Metadata Types.
 *              Shared by SalaryCalculationService (triggers) and the salaryCalculator LWC.
 *              Allows admins to update tax brackets/rates without code deployment.
 * @author Modernization Enhancement
 * @date 2026-03-25
 */
public with sharing class TaxConfigurationService {

    // Lets tests supply records in place of the query, so they do not depend on
    // the values an admin has set in the org. An empty list means "no record".
    @TestVisible
    private static List<Tax_Configuration__mdt> testConfigs;

    private class TaxConfigurationException extends Exception {}

    /**
     * @description Gets the active tax configuration.
     *              Falls back to the complete set of hard-coded 2026 defaults if no active
     *              CMDT record exists, or if the record is incomplete or invalid.
     * @return Map with keys: standardDeduction, socialSecurityRate, socialSecurityWageBase,
     *         medicareRate, taxBrackets (List of bracket maps), taxYear
     */
    @AuraEnabled(cacheable=true)
    public static Map<String, Object> getActiveTaxConfiguration() {
        try {
            List<Tax_Configuration__mdt> configs = [
                SELECT Tax_Year__c, Standard_Deduction__c, Social_Security_Rate__c,
                       Social_Security_Wage_Base__c, Medicare_Rate__c, Tax_Brackets_JSON__c
                FROM Tax_Configuration__mdt
                WHERE Is_Active__c = true
                ORDER BY Tax_Year__c DESC
                LIMIT 1
            ];

            if (Test.isRunningTest() && testConfigs != null) {
                configs = testConfigs;
            }

            if (!configs.isEmpty()) {
                return buildConfigMap(configs[0]);
            }

            // Fallback to hard-coded defaults if no CMDT record exists
            return getDefaultConfiguration();

        } catch (Exception e) {
            System.debug(LoggingLevel.ERROR, 'Error reading tax configuration: ' + e.getMessage());
            return getDefaultConfiguration();
        }
    }

    /**
     * @description Converts a configuration value (Integer, Decimal or Double) to Decimal
     * @param value Numeric value from the configuration map, or null
     * @return The value as a Decimal, or null
     */
    public static Decimal toDecimal(Object value) {
        return value == null ? null : Decimal.valueOf(String.valueOf(value));
    }

    private static Map<String, Object> buildConfigMap(Tax_Configuration__mdt config) {
        Map<String, Object> result = new Map<String, Object>();
        result.put('taxYear', config.Tax_Year__c);
        result.put('standardDeduction', config.Standard_Deduction__c);
        result.put('socialSecurityRate', config.Social_Security_Rate__c);
        result.put('socialSecurityWageBase', config.Social_Security_Wage_Base__c);
        result.put('medicareRate', config.Medicare_Rate__c);

        for (String key : new List<String>{
            'standardDeduction', 'socialSecurityRate', 'socialSecurityWageBase', 'medicareRate'
        }) {
            Decimal value = toDecimal(result.get(key));
            if (value == null || value <= 0) {
                throw new TaxConfigurationException('Missing or invalid ' + key);
            }
        }

        result.put('taxBrackets', parseBrackets(config.Tax_Brackets_JSON__c));
        result.put('source', 'Custom Metadata');
        return result;
    }

    /**
     * @description Parses the bracket JSON. Throws if it is blank, malformed or incomplete,
     *              so the caller falls back to the defaults instead of understating tax.
     */
    private static List<Object> parseBrackets(String bracketsJson) {
        if (String.isBlank(bracketsJson)) {
            throw new TaxConfigurationException('Tax brackets are blank');
        }

        List<Object> brackets = (List<Object>) JSON.deserializeUntyped(bracketsJson);
        if (brackets.isEmpty()) {
            throw new TaxConfigurationException('Tax brackets are empty');
        }

        for (Object item : brackets) {
            Map<String, Object> bracket = (Map<String, Object>) item;
            Decimal lower = toDecimal(bracket.get('min'));
            Decimal upper = toDecimal(bracket.get('max'));
            Decimal rate = toDecimal(bracket.get('rate'));
            if (lower == null || upper == null || rate == null || upper <= lower) {
                throw new TaxConfigurationException('Each tax bracket needs min, max and rate, with max above min');
            }
        }
        return brackets;
    }

    private static Map<String, Object> getDefaultConfiguration() {
        Map<String, Object> defaults = new Map<String, Object>();
        defaults.put('taxYear', 2026);
        defaults.put('standardDeduction', 16100);
        defaults.put('socialSecurityRate', 0.062);
        defaults.put('socialSecurityWageBase', 184500);
        defaults.put('medicareRate', 0.0145);
        defaults.put('taxBrackets', new List<Object>{
            new Map<String, Object>{ 'min' => 0, 'max' => 12400, 'rate' => 0.10 },
            new Map<String, Object>{ 'min' => 12400, 'max' => 50400, 'rate' => 0.12 },
            new Map<String, Object>{ 'min' => 50400, 'max' => 105700, 'rate' => 0.22 },
            new Map<String, Object>{ 'min' => 105700, 'max' => 201775, 'rate' => 0.24 },
            new Map<String, Object>{ 'min' => 201775, 'max' => 256225, 'rate' => 0.32 },
            new Map<String, Object>{ 'min' => 256225, 'max' => 640600, 'rate' => 0.35 },
            new Map<String, Object>{ 'min' => 640600, 'max' => 999999999, 'rate' => 0.37 }
        });
        defaults.put('source', 'Default (no valid Custom Metadata found)');
        return defaults;
    }
}
