/**
 * @description Service to read tax configuration from Custom Metadata Types.
 *              Allows admins to update tax brackets/rates without code deployment.
 * @author Modernization Enhancement
 * @date 2026-03-25
 */
public with sharing class TaxConfigurationService {

    // Loaded once per transaction so bulk triggers don't repeat the metadata read
    private static TaxRates cachedRates;

    /**
     * @description Typed tax rates for server-side calculations. Uses the same source as the
     *              LWC salary calculator, so saved records and the UI always agree.
     * @return Active tax rates
     */
    public static TaxRates getActiveRates() {
        if (cachedRates == null) {
            cachedRates = new TaxRates(getActiveTaxConfiguration());
        }
        return cachedRates;
    }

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

        // Parse tax brackets JSON
        if (String.isNotBlank(config.Tax_Brackets_JSON__c)) {
            result.put('taxBrackets', JSON.deserializeUntyped(config.Tax_Brackets_JSON__c));
        }

        result.put('source', 'Custom Metadata');
        return result;
    }

    private static Map<String, Object> getDefaultConfiguration() {
        Map<String, Object> defaults = new Map<String, Object>();
        // Single filer, tax year 2026 (IRS Rev. Proc. 2025-32; SSA 2026 wage base)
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
        defaults.put('source', 'Default (no Custom Metadata found)');
        return defaults;
    }

    /**
     * @description Strongly typed view of the active tax configuration
     */
    public class TaxRates {
        public Decimal standardDeduction;
        public Decimal socialSecurityRate;
        public Decimal socialSecurityWageBase;
        public Decimal medicareRate;
        public List<TaxBracket> brackets = new List<TaxBracket>();

        private TaxRates(Map<String, Object> config) {
            Map<String, Object> defaults = getDefaultConfiguration();
            this.standardDeduction = numberFrom(config, defaults, 'standardDeduction');
            this.socialSecurityRate = numberFrom(config, defaults, 'socialSecurityRate');
            this.socialSecurityWageBase = numberFrom(config, defaults, 'socialSecurityWageBase');
            this.medicareRate = numberFrom(config, defaults, 'medicareRate');

            Object rawBrackets = config.get('taxBrackets') != null
                ? config.get('taxBrackets')
                : defaults.get('taxBrackets');
            for (Object rawBracket : (List<Object>) rawBrackets) {
                this.brackets.add(new TaxBracket((Map<String, Object>) rawBracket));
            }
        }
    }

    /**
     * @description One federal income tax bracket
     */
    public class TaxBracket {
        public Decimal lowerLimit;
        public Decimal upperLimit;
        public Decimal rate;

        private TaxBracket(Map<String, Object> source) {
            this.lowerLimit = toDecimal(source.get('min'));
            this.upperLimit = toDecimal(source.get('max'));
            this.rate = toDecimal(source.get('rate'));
        }
    }

    private static Decimal numberFrom(Map<String, Object> config, Map<String, Object> defaults, String key) {
        return toDecimal(config.get(key) != null ? config.get(key) : defaults.get(key));
    }

    // Parsed JSON yields Integer, Decimal or Double depending on the literal
    private static Decimal toDecimal(Object value) {
        return Decimal.valueOf(String.valueOf(value));
    }
}
