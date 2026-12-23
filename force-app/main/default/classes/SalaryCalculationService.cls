/**
 * @description Service class for calculating take-home pay including tax deductions
 * Rates come from TaxConfigurationService (Tax_Configuration__mdt), shared with the salary calculator LWC
 * @author Temitayo Oluwalade
 * @date 2024
 */
public with sharing class SalaryCalculationService {
    
    /**
     * @description Calculates take-home pay for job applications with salary
     * @param jobApplications List of Job Application records
     */
    public static void calculateTakeHomePay(List<Job_Application__c> jobApplications) {
        for (Job_Application__c jobApp : jobApplications) {
            if (jobApp.Salary__c != null && jobApp.Salary__c > 0) {
                calculateTaxesAndTakeHome(jobApp);
            } else {
                clearTaxFields(jobApp);
            }
        }
    }
    
    /**
     * @description Blanks the calculated fields so a removed salary doesn't leave stale figures behind
     * @param jobApp Job Application record
     */
    private static void clearTaxFields(Job_Application__c jobApp) {
        jobApp.Federal_Tax__c = null;
        jobApp.Social_Security_Tax__c = null;
        jobApp.Medicare_Tax__c = null;
        jobApp.Take_Home_Pay_Yearly__c = null;
        jobApp.Take_Home_Pay_Monthly__c = null;
    }
    
    /**
     * @description Calculates all tax components and take-home pay for a single job application
     * @param jobApp Job Application record
     */
    private static void calculateTaxesAndTakeHome(Job_Application__c jobApp) {
        Decimal grossSalary = jobApp.Salary__c;
        
        // Calculate federal income tax
        Decimal federalTax = calculateFederalIncomeTax(grossSalary);
        
        // Calculate Social Security tax (6.20% up to wage base limit)
        Decimal socialSecurityTax = calculateSocialSecurityTax(grossSalary);
        
        // Calculate Medicare tax (1.45% on all income)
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
        
        TaxConfigurationService.TaxRates rates = TaxConfigurationService.getActiveRates();
        
        // Apply standard deduction
        Decimal taxableIncome = Math.max(0, grossIncome - rates.standardDeduction);
        
        if (taxableIncome <= 0) {
            return 0;
        }
        
        Decimal totalTax = 0;
        Decimal remainingIncome = taxableIncome;
        
        for (TaxConfigurationService.TaxBracket bracket : rates.brackets) {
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
        
        return totalTax.setScale(2, System.RoundingMode.HALF_UP);
    }
    
    /**
     * @description Calculates Social Security tax (6.20% up to wage base)
     * @param grossIncome Gross annual income
     * @return Social Security tax amount
     */
    public static Decimal calculateSocialSecurityTax(Decimal grossIncome) {
        if (grossIncome == null || grossIncome <= 0) {
            return 0;
        }
        
        TaxConfigurationService.TaxRates rates = TaxConfigurationService.getActiveRates();
        Decimal taxableWages = Math.min(grossIncome, rates.socialSecurityWageBase);
        
        return (taxableWages * rates.socialSecurityRate).setScale(2, System.RoundingMode.HALF_UP);
    }
    
    /**
     * @description Calculates Medicare tax (1.45% on all income)
     * @param grossIncome Gross annual income
     * @return Medicare tax amount
     */
    public static Decimal calculateMedicareTax(Decimal grossIncome) {
        if (grossIncome == null || grossIncome <= 0) {
            return 0;
        }

        return (grossIncome * TaxConfigurationService.getActiveRates().medicareRate).setScale(2, System.RoundingMode.HALF_UP);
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
}
