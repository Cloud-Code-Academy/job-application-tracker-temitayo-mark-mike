// Source for docs/guides/LEARNING_PATH.md and docs/learning-path.html.
// Edit here, then run: npm run docs:learning
const C = 'force-app/main/default/classes/';
const L = 'force-app/main/default/lwc/';
const O = 'force-app/main/default/objects/Job_Application__c/';
const T = 'force-app/main/default/triggers/';

module.exports = [
    {
        stage: 'Foundations',
        goal: 'You can move around the org, the code and Git without help.',
        topics: [
            {
                id: 'web', title: 'How a web app fits together', kind: 'Wider tech',
                why: 'Salesforce is a web app: a browser asks a server for data, and the server reads a database. Every later topic is one of those three parts.',
                learn: ['Browser, server and database', 'HTTP requests, responses and status codes', 'JSON'],
                read: [`${L}salaryCalculator/salaryCalculator.js`],
                practice: 'Open any website, press F12 and find a request in the Network tab. Then find the two lines in the calculator that import Apex: those are its calls to the server.',
                check: 'When you type a salary, which work happens in the browser and which on the server?'
            },
            {
                id: 'git', title: 'Git and the command line', kind: 'Wider tech',
                why: 'All work here goes through branches and pull requests. Falling behind main is the most common way team work goes wrong.',
                learn: ['cd, ls and running commands', 'commit, branch, push, pull and merge', 'Pull requests and conflicts'],
                read: ['CLAUDE.md', 'package.json'],
                practice: 'Create a branch, fix a typo in a document, commit it and run git log to see it. Then run git log --oneline main..HEAD and explain the output.',
                check: 'Your branch is 17 commits behind main. What could go wrong if you keep building on it?'
            },
            {
                id: 'model', title: 'The data model', kind: 'Salesforce',
                why: 'Objects are tables, fields are columns and records are rows. Everything else in the project reads or writes these.',
                learn: ['Standard and custom objects', 'Field types', 'Lookup and master-detail relationships'],
                read: [`${O}Job_Application__c.object-meta.xml`, `${O}fields/Primary_Contact__c.field-meta.xml`, 'force-app/main/default/objects/Interview_Feedback__c/fields/Job_Application__c.field-meta.xml'],
                practice: 'Draw Job Application, Contact, Interview Feedback and Competency Rating as boxes. Label each line lookup or master-detail, using the field files.',
                check: 'Interview Feedback has no OwnerId field. Why?'
            },
            {
                id: 'rules', title: 'Validation rules and formulas', kind: 'Salesforce',
                why: 'Rules protect data however it arrives: the page, an import or code.',
                learn: ['Formula syntax: AND, OR, ISBLANK, ISPICKVAL', 'ISNEW, ISCHANGED and PRIORVALUE'],
                read: [`${O}validationRules/Application_Date_Validation.validationRule-meta.xml`, `${O}validationRules/Status_Progression_Validation.validationRule-meta.xml`],
                practice: 'Break each rule on purpose in your org. Then write a rule that requires a Follow-up Date once the status is Applied.',
                check: 'The date rule used to run on every edit. Why did that lock any application more than a year old?'
            },
            {
                id: 'access', title: 'Who can see what', kind: 'Salesforce',
                why: 'Access is decided at three levels: object, field and record. A user needs all three.',
                learn: ['Profiles and permission sets', 'Field-level security', 'Organization-wide defaults and sharing', 'Apex class access'],
                read: ['force-app/main/default/permissionsets/Job_Application_User.permissionset-meta.xml', `${O}Job_Application__c.object-meta.xml`],
                practice: 'Create a user with only the Job Application User permission set, log in as them and list what they cannot do.',
                check: 'sharingModel is ReadWrite. Can one user see another user\'s salary, and is that what you want?'
            },
            {
                id: 'flow', title: 'Flow', kind: 'Salesforce',
                why: 'Flow automates work without code. It is the right first choice for simple steps.',
                learn: ['Record-triggered flows', 'Entry conditions', 'Before-save and after-save', 'When to choose Apex instead'],
                read: ['force-app/main/default/flows/Job_Application_Workflow.flow-meta.xml'],
                practice: 'Remove the entry condition in a test org, edit the Notes on an Applied record twice, and count the emails. Put the condition back.',
                check: 'This Flow sends email and Apex creates the tasks. What went wrong when both created tasks?'
            }
        ]
    },
    {
        stage: 'Junior',
        goal: 'You can read any class here and safely make a small change with a test.',
        topics: [
            {
                id: 'prog', title: 'Programming basics', kind: 'Wider tech',
                why: 'Apex and JavaScript share the same ideas. Learn them once.',
                learn: ['Variables and types', 'if, switch and loops', 'Methods and return values', 'Lists, sets and maps'],
                read: [`${C}SalaryCalculationService.cls`],
                practice: 'Work out the federal tax on $60,000 by hand using the brackets, then check it with the calculator.',
                check: 'Why does the code loop over tax brackets instead of multiplying the salary by one rate?'
            },
            {
                id: 'apex', title: 'Apex classes', kind: 'Salesforce',
                why: 'Apex is Salesforce\'s server language. Rules too complex for Flow live here.',
                learn: ['Classes, methods and static', 'public and private', 'with sharing and inherited sharing', 'Execute Anonymous and debug logs'],
                read: [`${C}TaskCreationService.cls`],
                practice: 'Add a task for the Interviewing status. Which test should fail, and why?',
                check: 'Apex ignores upper and lower case. Why did a variable called enrichmentType break code that used the type EnrichmentType?'
            },
            {
                id: 'soql', title: 'SOQL and SQL', kind: 'Both',
                why: 'SOQL reads records. It is a smaller cousin of SQL, which nearly every other system uses.',
                learn: ['SELECT, WHERE, ORDER BY and LIMIT', 'Parent and child queries', 'Aggregates', 'SQL joins, for comparison'],
                read: [`${C}ContactAssignmentService.cls`, `${C}ApplicationAnalyticsService.cls`],
                practice: 'Write a query for the number of applications per status. Then write the same thing in SQL.',
                check: 'How does one query return each company together with only its oldest contact?'
            },
            {
                id: 'trigger', title: 'Triggers', kind: 'Salesforce',
                why: 'A trigger runs your code whenever records are saved, wherever the save came from.',
                learn: ['Before and after', 'Trigger.new and Trigger.oldMap', 'One trigger per object, with a handler class'],
                read: [`${T}JobApplicationTrigger.trigger`, `${C}JobApplicationTriggerHandler.cls`],
                practice: 'Follow one new record through the handler and write down each step in order.',
                check: 'A new record has no Id in before insert. How did that stop contacts being assigned?'
            },
            {
                id: 'bulk', title: 'Governor limits and bulk code', kind: 'Salesforce',
                why: 'Salesforce shares servers between customers, so each transaction has limits. A trigger can receive 200 records at once.',
                learn: ['No queries or saves inside loops', 'Collect, query once, then use a map', 'Row limits'],
                read: [`${C}EventValidationHandler.cls`],
                practice: 'Find the single query in validateDoubleBooking. Explain how it serves 200 events.',
                check: 'Why does the query only read the period being booked instead of every event?'
            },
            {
                id: 'tests', title: 'Apex tests', kind: 'Salesforce',
                why: 'Tests let you change code without fear. Production needs 75% coverage, but coverage only shows that a line ran, not that it was right.',
                learn: ['Arrange, act, assert', '@TestSetup and data factories', 'Testing 200 records', 'Testing failures'],
                read: [`${C}JobApplicationCleanupBatchTest.cls`, `${C}EventValidationHandlerTest.cls`],
                practice: 'Undo one fix in ContactAssignmentService and confirm that a test fails. Then restore it.',
                check: 'Find a test here that ends in System.assert(true). What does it prove?'
            },
            {
                id: 'js', title: 'JavaScript, HTML and CSS', kind: 'Wider tech',
                why: 'Lightning Web Components are standard web code. These skills work in any web job.',
                learn: ['Arrow functions, map and filter', 'Promises and async/await', 'Semantic HTML', 'Flexbox and grid'],
                read: [`${L}applicationAnalyticsDashboard/applicationAnalyticsDashboard.js`],
                practice: 'In the browser console, turn a list of applications into a count per status with reduce.',
                check: 'new Date("2026-01-15") can display as January 14. Why, and how does formatDate avoid it?'
            }
        ]
    },
    {
        stage: 'Mid-level',
        goal: 'You can own a feature from the database to the screen, and ship it.',
        topics: [
            {
                id: 'lwc', title: 'Lightning Web Components', kind: 'Salesforce',
                why: 'Components are the pages people use. They pair an HTML template with a JavaScript class.',
                learn: ['Templates and getters', '@api and @wire', 'Calling Apex directly', 'refreshApex', 'Navigation'],
                read: [`${L}errorPanel/errorPanel.js`, `${L}jobApplicationDashboard/jobApplicationDashboard.js`],
                practice: 'Show c-error-panel with a retry button when the record dashboard fails to load.',
                check: 'refreshApex needs the wired result, not the function. Where does the dashboard keep it?'
            },
            {
                id: 'jest', title: 'Testing components', kind: 'Both',
                why: 'Jest runs in seconds without an org, and most JavaScript teams use it or something close to it.',
                learn: ['Rendering a component', 'Mocking Apex and wires', 'Testing what the user sees'],
                read: [`${L}calendarIntegration/__tests__/calendarIntegration.test.js`],
                practice: 'Run npm test -- salaryCalculator. Change a tax bracket, watch it fail, and restore it. Then write a first test for executiveKpiDashboard.',
                check: 'Why do these tests read the page instead of checking element.salary?'
            },
            {
                id: 'ux', title: 'Usable and accessible pages', kind: 'Wider tech',
                why: 'A page should work on a phone, with a keyboard and with a screen reader.',
                learn: ['Buttons, not clickable divs', 'Focus and colour contrast', 'Loading, empty and error states'],
                read: [`${L}calendarIntegration/calendarIntegration.html`],
                practice: 'Book an interview using only the keyboard. Note every place you get stuck.',
                check: 'What should the analytics page show while loading, with no data, and after an error?'
            },
            {
                id: 'async', title: 'Background work', kind: 'Salesforce',
                why: 'Large or slow work should not make a person wait.',
                learn: ['Batch, Queueable and Scheduled Apex', 'Stateful batches', 'Choosing between them'],
                read: [`${C}JobApplicationCleanupBatch.cls`, `${C}JobApplicationCleanupScheduler.cls`, `${C}SalaryMarketAnalysisBatch.cls`],
                practice: 'Schedule UPDATE_STALE to run daily in a test org. Make one stale record and confirm it closes.',
                check: 'The salary batch used to schedule itself again each time it finished. How many jobs exist after five weeks?'
            },
            {
                id: 'api', title: 'Calling other systems', kind: 'Both',
                why: 'Real systems talk to each other, and the other side will sometimes be slow, wrong or down.',
                learn: ['REST and JSON', 'Named Credentials', 'Timeouts and retries', 'Mocking callouts in tests'],
                read: [`${C}WeatherAPIService.cls`, `${C}SalaryDataAPIService.cls`],
                practice: 'Call a free public API from Apex through a Named Credential, with a mock test for success and for a 500 error.',
                check: 'Why must an API key never be committed, even if you delete it later?'
            },
            {
                id: 'debug', title: 'Finding the cause', kind: 'Wider tech',
                why: 'Good debugging is a method: reproduce it, narrow it down, prove the cause, then fix it.',
                learn: ['Reading an error from the top', 'Debug logs and browser tools', 'Changing one thing at a time', 'Turning each bug into a test'],
                read: ['docs/guides/COMPREHENSIVE_DEBUGGING_GUIDE.md'],
                practice: 'Run npm test -- interviewFeedbackCollector. Explain in one sentence why the suite fails, then fix one test.',
                check: 'What is the difference between making an error disappear and fixing its cause?'
            },
            {
                id: 'cicd', title: 'Deploying and CI/CD', kind: 'Both',
                why: 'If checks run by themselves, broken code cannot sit unnoticed.',
                learn: ['Salesforce CLI (sf)', 'Scratch orgs and sandboxes', 'Validating before deploying', 'GitHub Actions'],
                read: ['.github/workflows/scratch-deploy-run-tests-scan.yml', 'docs/project/DEPLOYMENT_CHECKLIST.md'],
                practice: 'Validate with sf project deploy start --dry-run --source-dir force-app. Then draft a GitHub Action that runs npm ci and npm test on each pull request.',
                check: 'The current workflow only runs when someone starts it. What did that allow to happen?'
            }
        ]
    },
    {
        stage: 'Senior',
        goal: 'You can choose between designs, explain the trade-offs and raise the level of the team.',
        topics: [
            {
                id: 'arch', title: 'Design and layers', kind: 'Both',
                why: 'Structure decides how expensive the next change will be.',
                learn: ['Triggers, services and data access', 'One rule in one place', 'When a pattern is not worth it'],
                read: ['docs/reference/ARCHITECTURE_DECISIONS_GUIDE.md', `${C}TaxConfigurationService.cls`],
                practice: 'Tax rules appear in JavaScript, Apex and Custom Metadata. Propose one source of truth and compare it with pull request #8.',
                check: 'What does copying the tax rules into JavaScript gain, and what does it cost?'
            },
            {
                id: 'security', title: 'Security', kind: 'Both',
                why: 'Assume every input is hostile and every log will be read.',
                learn: ['Object and field checks in Apex', 'Injection, including CSV formulas', 'Least privilege', 'The OWASP Top 10'],
                read: [`${C}SecurityGovernanceService.cls`, `${C}FeedbackSharingService.cls`],
                practice: 'The Manager permission set grants Modify All. Write down who needs that, and what you would grant instead.',
                check: 'An audit log here used to include the session ID. What could someone do with it?'
            },
            {
                id: 'scale', title: 'Performance at scale', kind: 'Both',
                why: 'Code that is fast with 30 records can fail with 300,000.',
                learn: ['Selective queries and indexes', 'Caching and stale data', 'Paging', 'Measuring before optimizing'],
                read: [`${C}ApplicationAnalyticsService.cls`, `${C}PerformanceCacheService.cls`],
                practice: 'getApplicationAnalytics loads every application. Redesign it with aggregate queries and measure both versions.',
                check: 'Why is getConflicts not cacheable when getUpcomingInterviews is?'
            },
            {
                id: 'events', title: 'Event-driven design', kind: 'Both',
                why: 'Events let systems react to each other without being tied together. Kafka and AWS queues use the same idea.',
                learn: ['Platform Events', 'Publish and subscribe', 'Retries and handling the same event twice'],
                read: [`${C}JobApplicationEventPublisher.cls`, `${C}JobApplicationEventSubscriber.cls`],
                practice: 'Draw what happens if the subscriber fails halfway. How would you recover?',
                check: 'When is an event better than a direct method call, and when is it worse?'
            },
            {
                id: 'cloud', title: 'Beyond Salesforce', kind: 'Wider tech',
                why: 'Seniors know when Salesforce is the wrong place for a job.',
                learn: ['A small API in Node.js or Python', 'PostgreSQL', 'Docker', 'One cloud provider', 'OAuth'],
                read: ['scripts/documentation-migration/src/core/SalesforceClient.ts'],
                practice: 'Build a small service that searches a job board and creates Saved applications through the Salesforce REST API.',
                check: 'Would you run that service on Salesforce or outside it? Give two reasons.'
            },
            {
                id: 'honest', title: 'Honest metrics and judgement', kind: 'Both',
                why: 'People make decisions from dashboards. A made-up number is worse than a missing one.',
                learn: ['Where each number comes from', 'Saying "not measured"', 'Reviewing generated code'],
                read: [`${C}IntegrationDeploymentService.cls`, `${L}integrationDeploymentDashboard/integrationDeploymentDashboard.html`],
                practice: 'Pick one sample figure on an admin dashboard. Either connect it to real data or argue for removing it.',
                check: 'The README says 100% of tests pass. How would you check that yourself?'
            },
            {
                id: 'lead', title: 'Leading and reviewing', kind: 'Wider tech',
                why: 'A senior is judged by what the team ships, not only by their own code.',
                learn: ['Reviews that teach', 'Writing a short design proposal', 'Splitting work', 'Mentoring'],
                read: ['docs/guides/TEAM_COLLABORATION_GUIDE.md', 'docs/project/CAPSTONE_REQUIREMENTS.md'],
                practice: 'Compare the requirements with main, and with mike_branch and mark_branch. Propose an order for merging the missing features.',
                check: 'A teammate\'s branch has 20 merge conflicts. What do you do first?'
            }
        ]
    }
];
