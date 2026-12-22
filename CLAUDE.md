# Project Context

Enterprise Job Application Tracker — a Salesforce capstone project built by Temitayo, Mark, and Mike for Cloud Code Academy.

## Tech Stack

- **Platform:** Salesforce (API v62.0 / Winter '25)
- **Backend:** Apex (trigger-handler-service pattern)
- **Frontend:** Lightning Web Components (14 components plus 2 shared modules)
- **Testing:** Apex test classes + Jest (sfdx-lwc-jest)
- **CI/CD:** GitHub Actions (scratch org deploy + test + scan)
- **Source format:** SFDX project, single `force-app` package directory

## Architecture

```
Trigger → TriggerHandler → Service classes → LWC (via @AuraEnabled/@wire)
```

- **Triggers:** `JobApplicationTrigger`, `InterviewFeedbackTrigger`, `EventValidationTrigger`
- **Handlers:** `JobApplicationTriggerHandler`, `JobApplicationEventTriggerHandler`
- **Services:** Domain logic in `*Service.cls` classes (e.g., `SalaryCalculationService`, `InterviewCalendarService`, `InterviewFeedbackService`, `FeedbackAnalyticsService`)
- **Async:** Batch (`SalaryMarketAnalysisBatch`, `JobApplicationCleanupBatch`, `FeedbackDataRetentionBatch`), Queueable (`EmailNotificationQueue`, `JobApplicationEnrichmentQueue`), Schedulable
- **Platform Events:** `Job_Application_Event__e` with publisher/subscriber pattern
- **External APIs:** `SalaryBenchmarkService`, `CompanyDataService`, `SalaryDataAPIService`, `WeatherAPIService` (use Named Credentials: `callout:Salary_Benchmark_API`, `callout:Company_Data_API`, `callout:Salary_Data_API`, `callout:Weather_API`)

## Key Custom Objects

| Object | Type | Purpose |
|--------|------|---------|
| `Job_Application__c` | Custom Object | Core tracker — 25+ fields, validation rules, list views |
| `Interview_Feedback__c` | Custom Object | Feedback collection with ratings and competency tracking |
| `Competency_Rating__c` | Custom Object | Individual skill ratings linked to feedback |
| `Feedback_Template__c` | Custom Object | Configurable feedback form templates |
| `Feedback_Share__c` | Custom Object | Token-based feedback sharing with mentors |
| `Job_Application_Event__e` | Platform Event | Async notifications for status changes |
| `Tax_Configuration__mdt` | Custom Metadata Type | Admin-managed tax brackets (no-code updates) |

## LWC Components

| Component | Purpose |
|-----------|---------|
| `jobTrackerHomePage` | App landing page with hero, animated counters, pipeline viz |
| `jobApplicationDashboard` | Main dashboard with metrics and application list |
| `salaryCalculator` | Take-home pay and two-offer comparison (wired to TaxConfigurationService) |
| `calendarIntegration` | Interview scheduling checked against the user's real calendar |
| `applicationAnalyticsDashboard` | Pipeline analytics with drag-and-drop status board and monthly trend |
| `interviewFeedbackCollector` | Feedback entry form with competency ratings |
| `mobileFeedbackCapture` | Mobile-optimized feedback capture |
| `performanceDashboard` | Interview feedback ratings, trend and recommendations |
| `errorPanel` | Reusable error display with retry capability |
| `securityGovernanceDashboard` | Compliance dashboard (mostly sample data, labelled as such) |
| `executiveKpiDashboard` | Job search summary with CSV reports |
| `integrationDeploymentDashboard` | Deployment status (mostly sample data, labelled as such) |
| `performanceOptimizationDashboard` | Performance metrics (mostly sample data, labelled as such) |
| `trackerStyles` | Shared CSS module: `@import 'c/trackerStyles'` for page header, cards, stats, bars, rows |
| `trackerUtils` | Shared JS: status colors, dates, currency, CSV, `reduceError` |
| `documentationViewer` | In-app documentation with sidebar navigation |

## Commands

```bash
# Deploy to default org
sf project deploy start --source-dir force-app --target-org myCapstoneOrg

# Run all Apex tests
sf apex run test --target-org myCapstoneOrg --code-coverage --result-format human

# Run LWC Jest tests
npm run test:unit

# Lint
npm run lint

# Open org
sf org open --target-org myCapstoneOrg
```

## Connected Orgs

- **DevHub:** `cloud-code-academy` (samuel.* username)
- **Default Org:** `myCapstoneOrg` (capstone@taju.com)
- **Scratch Org:** `cloud-code-scratch` (expires periodically)

## Known Pre-Existing Issues

These exist in the codebase but are NOT regressions from recent work:

- `Job_Application_Workflow.flow-meta.xml` — excluded in `.forceignore`: broken XML, and it would duplicate the tasks `TaskCreationService` creates
- Six `InterviewFeedback*` test classes — excluded in `.forceignore`: written against service methods that were never built
- `*__kav` article types — only deploy to orgs with Knowledge enabled
- `scripts/documentation-migration` — separate TypeScript package with its own failing tests; not part of `npm test`

## Documentation

```
docs/
├── README.md                          # Documentation index
├── PROJECT_DOCUMENTATION_NAVIGATOR.md # Use-case navigation
├── guides/                            # Learning & development
├── reference/                         # Technical specs (API, architecture, data dictionary)
└── project/                           # Admin guide, deployment checklist, requirements
```

See `MODERNIZATION_CHANGELOG.md` at root for the full history of recent upgrades.

## Conventions

- **Sharing:** All service classes use `inherited sharing` (inherits caller's sharing context)
- **API auth:** Named Credentials only — never hard-code API keys
- **LWC reactivity:** No `@track` on properties (reactive by default since API 48.0)
- **LWC UI pattern:** Import `c/trackerStyles` and use its classes (`page`, `page-header`, `card`, `stats`, `bar-row`, `row`); no emojis
- **Testing:** Test classes follow `*Test.cls` naming; use `TestDataFactory` for test data
- **Tax config:** Managed via `Tax_Configuration__mdt` — the trigger, `SalaryCalculationService` and the calculator all read it
- **Dates in LWC:** Parse with `parseDate` from `c/trackerUtils`; give `lightning-input` datetimes ISO/UTC values
- **Metrics:** Return null when something is not measured; never a made-up number
