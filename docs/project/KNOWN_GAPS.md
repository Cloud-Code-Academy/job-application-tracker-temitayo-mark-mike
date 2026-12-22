# Known gaps

## Code excluded from deployment

These files are listed in `.forceignore`. They have never compiled, and one class that doesn't compile
fails an entire deployment. Finish or delete them, then remove their `.forceignore` lines.

| Files | Why they don't compile |
|---|---|
| `FeedbackQueryOptimizationService` and its test | Calls `FeedbackAnalyticsService` methods that don't exist and writes to a missing object, `Interview_Feedback_Performance_Log__c` |
| `InterviewFeedbackDataMigration`, `InterviewFeedbackMigrationBatch` | Read `Interview_Notes__c`, `Interview_Date__c` and `Company__c`, which aren't on `Job_Application__c` |
| `InterviewFeedback` tests: `AccessibilityTest`, `ComprehensiveTest`, `DeploymentValidation`, `ErrorHandlingTest`, `IntegrationTest`, `LoadTest`, `PerformanceTest` | Call service methods that were never written |
| `lwc/mobileFeedbackCapture` | Needs three `InterviewFeedbackService` methods: `createInterviewFeedback`, `getJobApplicationsForUser`, `uploadFeedbackAttachment` |
| `lwc/performanceDashboard` | Expects different parameters and data from `FeedbackAnalyticsService`, plus a `ChartJS` static resource |

## Dashboards that show simulated values

These components aren't on any page. Don't treat their numbers as real until the Apex behind them is finished.

- `integrationDeploymentDashboard`: test, coverage and integration results in `IntegrationDeploymentService` are hard-coded.
- `securityGovernanceDashboard`: several checks in `SecurityGovernanceService` always return `true`, and the audit data is simulated.
- `performanceOptimizationDashboard`: cache and query metrics in `PerformanceOptimizationService` are simulated.
- `executiveKpiDashboard`: `ExecutiveReportingService` reports a fixed average response time of 5.2 days.

## Workflow flow is a draft

`Job_Application_Workflow` is now valid but set to Draft. It creates tasks that `TaskCreationService` already
creates, and emails the owner on status changes. Decide which one should own that work before activating it.
