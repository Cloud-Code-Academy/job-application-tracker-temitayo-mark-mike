/**
 * @description Service class for calculating take-home pay including tax deductions
 * Federal brackets, deduction, Social Security and Medicare values come from
 * TaxConfigurationService (Tax_Configuration__mdt), the same source the salaryCalculator LWC uses
 * @author Temitayo Oluwalade
 * @date 2024
 */
public with sharing class SalaryCalculationService {
    
    // Tax rules for this transaction. Loaded once, on first use, so a bulk trigger
    // costs at most one query however many records it processes.
    private static TaxRules cachedRules;

    /**
     * @description Returns the active tax rules, reading them on first use only.
     *              TaxConfigurationService supplies its built-in defaults when the
     *              Custom Metadata record is missing or unusable.
     * @return Tax rules shared by every calculation in this transaction
     */
    private static TaxRules getRules() {
        if (cachedRules == null) {
            cachedRules = new TaxRules(TaxConfigurationService.getActiveTaxConfiguration());
        }
        return cachedRules;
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
        
        // Calculate Social Security tax (up to wage base limit)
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
        
        TaxRules rules = getRules();
        
        // Apply standard deduction
        Decimal taxableIncome = Math.max(0, grossIncome - rules.standardDeduction);
        
        if (taxableIncome <= 0) {
            return 0;
        }
        
        Decimal totalTax = 0;
        Decimal remainingIncome = taxableIncome;
        
        for (TaxBracket bracket : rules.brackets) {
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
        
        return roundToCents(totalTax);
    }
    
    /**
     * @description Calculates Social Security tax (up to wage base)
     * @param grossIncome Gross annual income
     * @return Social Security tax amount
     */
    public static Decimal calculateSocialSecurityTax(Decimal grossIncome) {
        if (grossIncome == null || grossIncome <= 0) {
            return 0;
        }
        
        TaxRules rules = getRules();
        Decimal taxableWages = Math.min(grossIncome, rules.socialSecurityWageBase);
        
        return roundToCents(taxableWages * rules.socialSecurityRate);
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

        return roundToCents(grossIncome * getRules().medicareRate);
    }

    /**
     * @description Rounds half up, like Math.round in the salaryCalculator LWC.
     *              The setScale default is half-even, which can differ by a cent.
     */
    private static Decimal roundToCents(Decimal amount) {
        return amount.setScale(2, RoundingMode.HALF_UP);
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
     * @description Typed copy of the TaxConfigurationService configuration map
     */
    private class TaxRules {
        public Decimal standardDeduction;
        public Decimal socialSecurityRate;
        public Decimal socialSecurityWageBase;
        public Decimal medicareRate;
        public List<TaxBracket> brackets = new List<TaxBracket>();
        
        public TaxRules(Map<String, Object> config) {
            this.standardDeduction = TaxConfigurationService.toDecimal(config.get('standardDeduction'));
            this.socialSecurityRate = TaxConfigurationService.toDecimal(config.get('socialSecurityRate'));
            this.socialSecurityWageBase = TaxConfigurationService.toDecimal(config.get('socialSecurityWageBase'));
            this.medicareRate = TaxConfigurationService.toDecimal(config.get('medicareRate'));
            
            for (Object item : (List<Object>) config.get('taxBrackets')) {
                Map<String, Object> bracket = (Map<String, Object>) item;
                this.brackets.add(new TaxBracket(
                    TaxConfigurationService.toDecimal(bracket.get('min')),
                    TaxConfigurationService.toDecimal(bracket.get('max')),
                    TaxConfigurationService.toDecimal(bracket.get('rate'))
                ));
            }
        }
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