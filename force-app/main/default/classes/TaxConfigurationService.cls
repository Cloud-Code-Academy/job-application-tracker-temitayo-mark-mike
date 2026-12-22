/**
 * @description Service to read tax configuration from Custom Metadata Types.
 *              Allows admins to update tax brackets/rates without code deployment.
 * @author Modernization Enhancement
 * @date 2026-03-25
 */
public with sharing class TaxConfigurationService {

    /**
     * @description Gets the active tax configuration for the LWC salary calculator.
     *              Falls back to hard-coded 2026 defaults if no CMDT record exists.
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

    private static Map<String, Object> buildConfigMap(Tax_Configuration__mdt config) {
        Map<String, Object> result = new Map<String, Object>();
        result.put('taxYear', config.Tax_Year__c);
        result.put('standardDeduction', config.Standard_Deduction__c);
        result.put('socialSecurityRate', config.Social_Security_Rate__c);
        result.put('socialSecurityWageBase', config.Social_Security_Wage_Base__c);
        result.put('medicareRate', config.Medicare_Rate__c);

        result.put('taxBrackets', JSON.deserializeUntyped(config.Tax_Brackets_JSON__c));
        
        // An incomplete record falls back to the defaults instead of breaking saves
        if (new Set<Object>(result.values()).contains(null)) {
            return getDefaultConfiguration();
        }

        result.put('source', 'Custom Metadata');
        return result;
    }

    private static Map<String, Object> getDefaultConfiguration() {
        Map<String, Object> defaults = new Map<String, Object>();
        defaults.put('taxYear', 2026);
        defaults.put('standardDeduction', 16100);
        defaults.put('socialSecurityRate', 0.062);
        defaults.put('socialSecurityWageBase', 184500);
        defaults.put('medicareRate', 0.0145);
        defaults.put('taxBrackets', JSON.deserializeUntyped(
            '[{"min":0,"max":12400,"rate":0.10},' +
            '{"min":12400,"max":50400,"rate":0.12},' +
            '{"min":50400,"max":105700,"rate":0.22},' +
            '{"min":105700,"max":201775,"rate":0.24},' +
            '{"min":201775,"max":256225,"rate":0.32},' +
            '{"min":256225,"max":640600,"rate":0.35},' +
            '{"min":640600,"max":999999999,"rate":0.37}]'
        ));
        defaults.put('source', 'Default (no Custom Metadata found)');
        return defaults;
    }
}
