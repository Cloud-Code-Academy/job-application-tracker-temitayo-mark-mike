/**
 * @description Service class for calculating take-home pay including tax deductions
 * Uses the active tax rules from TaxConfigurationService (Tax_Configuration__mdt), the same
 * source as the salaryCalculator component, so saved records and the calculator agree
 * @author Temitayo Oluwalade
 * @date 2024
 */
public with sharing class SalaryCalculationService {
    
    // Loaded once per transaction, so a bulk save runs a single metadata query
    @TestVisible
    private static TaxRules activeRules {
        get {
            if (activeRules == null) {
                activeRules = new TaxRules(TaxConfigurationService.getActiveTaxConfiguration());
            }
            return activeRules;
        }
        set;
    }
    
    /**
     * @description Calculates take-home pay for job applications with salary
     * @param jobApplications List of Job Application records
     */
    public static void calculateTakeHomePay(List<Job_Application__c> jobApplications) {
        for (Job_Application__c jobApp : jobApplications) {
            if (jobApp.Salary__c != null && jobApp.Salary__c > 0) {
                calculateTaxesAndTakeHome(jobApp);
            }
        }
    }
    
    /**
     * @description Calculates all tax components and take-home pay for a single job application
     * @param jobApp Job Application record
     */
    private static void calculateTaxesAndTakeHome(Job_Application__c jobApp) {
        Decimal grossSalary = jobApp.Salary__c;
        
        // Calculate federal income tax
        Decimal federalTax = calculateFederalIncomeTax(grossSalary);
        
        // Calculate Social Security tax (up to the wage base limit)
        Decimal socialSecurityTax = calculateSocialSecurityTax(grossSalary);
        
        // Calculate Medicare tax (on all income)
        Decimal medicareTax = calculateMedicareTax(grossSalary);
        
        // Calculate take-home pay
        Decimal totalTaxes = federalTax + socialSecurityTax + medicareTax;
        Decimal takeHomeYearly = grossSalary - totalTaxes;
        Decimal takeHomeMonthly = takeHomeYearly / 12;
        
        // Update the job application record
        jobApp.Federal_Tax__c = federalTax;
        jobApp.Social_Security_Tax__c = socialSecurityTax;
        jobApp.Medicare_Tax__c = medicareTax;
        jobApp.Take_Home_Pay_Yearly__c = takeHomeYearly;
        jobApp.Take_Home_Pay_Monthly__c = takeHomeMonthly;
    }
    
    /**
     * @description Calculates federal income tax using the active tax brackets
     * @param grossIncome Gross annual income
     * @return Federal income tax amount
     */
    public static Decimal calculateFederalIncomeTax(Decimal grossIncome) {
        if (grossIncome == null || grossIncome <= 0) {
            return 0;
        }
        
        // Apply standard deduction
        Decimal taxableIncome = Math.max(0, grossIncome - activeRules.standardDeduction);
        
        if (taxableIncome <= 0) {
            return 0;
        }
        
        Decimal totalTax = 0;
        Decimal remainingIncome = taxableIncome;
        
        for (TaxBracket bracket : activeRules.brackets) {
            if (remainingIncome <= 0) {
                break;
            }
            
            Decimal bracketWidth = bracket.upperLimit - bracket.lowerLimit;
            Decimal taxableInThisBracket = Math.min(remainingIncome, bracketWidth);
            
            if (taxableIncome > bracket.lowerLimit) {
                totalTax += taxableInThisBracket * bracket.rate;
                remainingIncome -= taxableInThisBracket;
            }
        }
        
        return totalTax.setScale(2);
    }
    
    /**
     * @description Calculates Social Security tax (up to the wage base)
     * @param grossIncome Gross annual income
     * @return Social Security tax amount
     */
    public static Decimal calculateSocialSecurityTax(Decimal grossIncome) {
        if (grossIncome == null || grossIncome <= 0) {
            return 0;
        }
        
        Decimal taxableWages = Math.min(grossIncome, activeRules.socialSecurityWageBase);
        
        return (taxableWages * activeRules.socialSecurityRate).setScale(2);
    }
    
    /**
     * @description Calculates Medicare tax (on all income)
     * @param grossIncome Gross annual income
     * @return Medicare tax amount
     */
    public static Decimal calculateMedicareTax(Decimal grossIncome) {
        if (grossIncome == null || grossIncome <= 0) {
            return 0;
        }

        return (grossIncome * activeRules.medicareRate).setScale(2);
    }

    /**
     * @description Calculates complete salary breakdown for Lightning Web Component
     * @param salary Gross annual salary
     * @return Map containing all tax calculations and take-home pay
     */
    @AuraEnabled(cacheable=false)
    public static Map<String, Decimal> calculateSalaryBreakdown(Decimal salary) {
        try {
            if (salary == null || salary <= 0) {
                return new Map<String, Decimal>{
                    'federalTax' => 0,
                    'socialSecurityTax' => 0,
                    'medicareTax' => 0,
                    'totalTax' => 0,
                    'takeHomeYearly' => 0,
                    'takeHomeMonthly' => 0,
                    'takeHomeBiWeekly' => 0,
                    'takeHomeWeekly' => 0
                };
            }

            // Calculate individual tax components
            Decimal federalTax = calculateFederalIncomeTax(salary);
            Decimal socialSecurityTax = calculateSocialSecurityTax(salary);
            Decimal medicareTax = calculateMedicareTax(salary);
            Decimal totalTax = federalTax + socialSecurityTax + medicareTax;

            // Calculate take-home pay in different intervals
            Decimal takeHomeYearly = salary - totalTax;
            Decimal takeHomeMonthly = takeHomeYearly / 12;
            Decimal takeHomeBiWeekly = takeHomeYearly / 26;
            Decimal takeHomeWeekly = takeHomeYearly / 52;

            return new Map<String, Decimal>{
                'federalTax' => federalTax.setScale(2),
                'socialSecurityTax' => socialSecurityTax.setScale(2),
                'medicareTax' => medicareTax.setScale(2),
                'totalTax' => totalTax.setScale(2),
                'takeHomeYearly' => takeHomeYearly.setScale(2),
                'takeHomeMonthly' => takeHomeMonthly.setScale(2),
                'takeHomeBiWeekly' => takeHomeBiWeekly.setScale(2),
                'takeHomeWeekly' => takeHomeWeekly.setScale(2)
            };

        } catch (Exception e) {
            System.debug('Error in calculateSalaryBreakdown: ' + e.getMessage());
            throw new AuraHandledException('Error calculating salary breakdown: ' + e.getMessage());
        }
    }
    
    /**
     * @description Typed view of the configuration map from TaxConfigurationService
     */
    @TestVisible
    private class TaxRules {
        public Decimal standardDeduction;
        public Decimal socialSecurityRate;
        public Decimal socialSecurityWageBase;
        public Decimal medicareRate;
        public List<TaxBracket> brackets = new List<TaxBracket>();
        
        public TaxRules(Map<String, Object> config) {
            this.standardDeduction = toDecimal(config.get('standardDeduction'));
            this.socialSecurityRate = toDecimal(config.get('socialSecurityRate'));
            this.socialSecurityWageBase = toDecimal(config.get('socialSecurityWageBase'));
            this.medicareRate = toDecimal(config.get('medicareRate'));
            
            // Defaults and parsed metadata use different list types, so read both through JSON
            List<Object> rawBrackets = (List<Object>) JSON.deserializeUntyped(
                JSON.serialize(config.get('taxBrackets'))
            );
            for (Object rawBracket : rawBrackets) {
                Map<String, Object> bracket = (Map<String, Object>) rawBracket;
                this.brackets.add(new TaxBracket(
                    toDecimal(bracket.get('min')),
                    toDecimal(bracket.get('max')),
                    toDecimal(bracket.get('rate'))
                ));
            }
        }
    }
    
    private static Decimal toDecimal(Object value) {
        return Decimal.valueOf(String.valueOf(value));
    }
    
    /**
     * @description Inner class to represent tax brackets
     */
    private class TaxBracket {
        public Decimal lowerLimit;
        public Decimal upperLimit;
        public Decimal rate;
        
        public TaxBracket(Decimal lower, Decimal upper, Decimal taxRate) {
            this.lowerLimit = lower;
            this.upperLimit = upper;
            this.rate = taxRate;
        }
    }
}