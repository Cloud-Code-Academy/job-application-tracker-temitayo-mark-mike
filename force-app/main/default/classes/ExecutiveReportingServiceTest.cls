/**
 * @description Tests for ExecutiveReportingService
 */
@isTest
private inherited sharing class ExecutiveReportingServiceTest {

    @TestSetup
    static void setup() {
        List<Job_Application__c> apps = TestDataFactory.createJobApplications(3, 'Applied', false);
        for (Job_Application__c app : apps) {
            app.Application_Date__c = Date.today();
        }
        insert apps;
    }

    @isTest
    static void unmeasuredAveragesAreNull() {
        Map<String, Object> kpis = ExecutiveReportingService.getExecutiveKPIs();
        System.assertEquals(3, kpis.get('thisMonthApplications'));
        System.assertEquals(null, kpis.get('averageResponseTime'), 'Must not report an invented average');
    }

    @isTest
    static void monthlyReportCountsEveryDay() {
        Map<String, Object> report = ExecutiveReportingService.getMonthlyPerformanceReport(null, null);
        List<Object> days = (List<Object>) report.get('dailyBreakdown');
        System.assertEquals(Date.daysInMonth(Date.today().year(), Date.today().month()), days.size());
        System.assertEquals(3, ((Map<String, Object>) report.get('statusDistribution')).get('Applied'));
        System.assertEquals(3, ((Map<String, Object>) report.get('monthOverMonth')).get('current'));
    }

    @isTest
    static void quarterlyReviewHasThreeMonths() {
        Map<String, Object> review = ExecutiveReportingService.getQuarterlyBusinessReview(null, null);
        System.assertEquals(3, ((List<Object>) review.get('monthlyTrends')).size());
        System.assertNotEquals(null, review.get('successMetrics'));
    }
}
