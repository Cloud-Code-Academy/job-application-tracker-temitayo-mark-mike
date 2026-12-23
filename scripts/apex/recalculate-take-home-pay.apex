// Recalculates saved tax and take-home pay on every Job Application that has a salary.
// Run after deploying new Tax_Configuration__mdt rates: records only recalculate on their own when the salary changes.
//   sf apex run --file scripts/apex/recalculate-take-home-pay.apex --target-org myCapstoneOrg
List<Job_Application__c> applications = [
    SELECT Id, Salary__c
    FROM Job_Application__c
    WHERE Salary__c > 0
    LIMIT 10000
];
SalaryCalculationService.calculateTakeHomePay(applications);

Integer failed = 0;
for (Database.SaveResult result : Database.update(applications, false)) {
    if (!result.isSuccess()) {
        failed++;
        // Usually a validation rule, such as an application date more than a year old
        System.debug(LoggingLevel.WARN, result.getErrors()[0].getMessage());
    }
}
System.debug('Recalculated ' + (applications.size() - failed) + ' of ' + applications.size() + ' applications');
