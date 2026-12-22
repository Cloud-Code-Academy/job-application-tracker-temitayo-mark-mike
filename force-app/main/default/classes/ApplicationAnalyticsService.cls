/**
 * @description Service class for providing job application analytics data
 * @author Temitayo Oluwalade
 * @date 2024
 */
public with sharing class ApplicationAnalyticsService {
    
    // Every Status__c value, in pipeline order
    private static final List<String> STATUS_ORDER = new List<String>{
        'Saved', 'Applying', 'Applied', 'Interviewing', 'Negotiating', 'Accepted', 'Closed'
    };
    private static final Integer STALE_AFTER_DAYS = 14;
    private static final Integer ACTION_WINDOW_DAYS = 7;
    
    /**
     * @description Gets comprehensive analytics data for job applications
     * @return Map containing all analytics data
     */
    @AuraEnabled(cacheable=true)
    public static Map<String, Object> getApplicationAnalytics() {
        try {
            Map<String, Object> analytics = new Map<String, Object>();
            
            // Get all job applications for the current user
            List<Job_Application__c> applications = [
                SELECT Id, Name, Company_Name__c, Position_Title__c, Status__c, 
                       Application_Date__c, Salary__c, LastModifiedDate, CreatedDate
                FROM Job_Application__c
                WHERE OwnerId = :UserInfo.getUserId()
                ORDER BY LastModifiedDate DESC
            ];
            
            // Calculate basic metrics
            analytics.put('totalApplications', applications.size());
            analytics.put('activeApplications', getActiveApplicationsCount(applications));
            analytics.put('interviewRate', calculateInterviewRate(applications));
            analytics.put('successRate', calculateSuccessRate(applications));
            
            // Status breakdown
            analytics.put('statusBreakdown', getStatusBreakdown(applications));
            
            // Recent activity
            analytics.put('recentActivity', getRecentActivity(applications));
            
            // Pipeline data
            analytics.put('pipeline', getPipelineData(applications));
            
            // Salary analytics
            Map<String, Object> salaryData = getSalaryAnalytics(applications);
            analytics.putAll(salaryData);
            
            return analytics;
            
        } catch (Exception e) {
            System.debug(LoggingLevel.ERROR, 'Error in getApplicationAnalytics: ' + e.getMessage());
            throw new AuraHandledException('Failed to load analytics data: ' + e.getMessage());
        }
    }
    
    /**
     * @description Counts active applications (not closed)
     * @param applications List of job applications
     * @return Number of active applications
     */
    private static Integer getActiveApplicationsCount(List<Job_Application__c> applications) {
        Integer count = 0;
        for (Job_Application__c app : applications) {
            if (app.Status__c != 'Closed') {
                count++;
            }
        }
        return count;
    }
    
    /**
     * @description Calculates interview rate percentage
     * @param applications List of job applications
     * @return Interview rate as percentage
     */
    private static Decimal calculateInterviewRate(List<Job_Application__c> applications) {
        if (applications.isEmpty()) {
            return 0;
        }
        
        Integer interviewingCount = 0;
        for (Job_Application__c app : applications) {
            if (app.Status__c == 'Interviewing' || app.Status__c == 'Negotiating' || 
                app.Status__c == 'Accepted') {
                interviewingCount++;
            }
        }
        
        return (Decimal.valueOf(interviewingCount) / applications.size()) * 100;
    }
    
    /**
     * @description Calculates success rate percentage
     * @param applications List of job applications
     * @return Success rate as percentage
     */
    private static Decimal calculateSuccessRate(List<Job_Application__c> applications) {
        if (applications.isEmpty()) {
            return 0;
        }
        
        Integer successCount = 0;
        for (Job_Application__c app : applications) {
            if (app.Status__c == 'Accepted') {
                successCount++;
            }
        }
        
        return (Decimal.valueOf(successCount) / applications.size()) * 100;
    }
    
    /**
     * @description Gets status breakdown data
     * @param applications List of job applications
     * @return List of status breakdown objects
     */
    private static List<Map<String, Object>> getStatusBreakdown(List<Job_Application__c> applications) {
        Map<String, Integer> statusCounts = new Map<String, Integer>();
        
        // Count applications by status
        for (Job_Application__c app : applications) {
            String status = app.Status__c;
            statusCounts.put(status, statusCounts.containsKey(status) ? statusCounts.get(status) + 1 : 1);
        }
        
        // Convert to list format
        List<Map<String, Object>> breakdown = new List<Map<String, Object>>();
        for (String status : STATUS_ORDER) {
            if (!statusCounts.containsKey(status)) continue;
            breakdown.add(new Map<String, Object>{
                'label' => status,
                'count' => statusCounts.get(status)
            });
        }
        
        return breakdown;
    }
    
    /**
     * @description Gets recent activity data
     * @param applications List of job applications
     * @return List of recent activity objects
     */
    private static List<Map<String, Object>> getRecentActivity(List<Job_Application__c> applications) {
        List<Map<String, Object>> activities = new List<Map<String, Object>>();
        
        // Get the 5 most recently modified applications
        Integer count = 0;
        for (Job_Application__c app : applications) {
            if (count >= 5) break;
            
            activities.add(new Map<String, Object>{
                'id' => app.Id,
                'title' => app.Company_Name__c,
                'subtitle' => app.Position_Title__c,
                'status' => app.Status__c,
                'lastModified' => app.LastModifiedDate
            });
            
            count++;
        }
        
        return activities;
    }
    
    /**
     * @description Gets pipeline data organized by status
     * @param applications List of job applications
     * @return List of pipeline stage objects
     */
    private static List<Map<String, Object>> getPipelineData(List<Job_Application__c> applications) {
        Map<String, List<Job_Application__c>> appsByStatus = new Map<String, List<Job_Application__c>>();
        
        // Group applications by status
        for (Job_Application__c app : applications) {
            String status = app.Status__c;
            if (!appsByStatus.containsKey(status)) {
                appsByStatus.put(status, new List<Job_Application__c>());
            }
            appsByStatus.get(status).add(app);
        }
        
        List<Map<String, Object>> pipeline = new List<Map<String, Object>>();
        
        for (String status : STATUS_ORDER) {
            List<Job_Application__c> statusApps = appsByStatus.get(status);
            if (statusApps == null) {
                statusApps = new List<Job_Application__c>();
            }
            
            List<Map<String, Object>> appData = new List<Map<String, Object>>();
            for (Job_Application__c app : statusApps) {
                appData.add(new Map<String, Object>{
                    'id' => app.Id,
                    'company' => app.Company_Name__c,
                    'position' => app.Position_Title__c,
                    'applicationDate' => app.Application_Date__c,
                    'salary' => app.Salary__c
                });
            }
            
            pipeline.add(new Map<String, Object>{
                'name' => status,
                'count' => statusApps.size(),
                'applications' => appData
            });
        }
        
        return pipeline;
    }
    
    /**
     * @description Gets salary analytics data
     * @param applications List of job applications
     * @return Map containing salary analytics
     */
    private static Map<String, Object> getSalaryAnalytics(List<Job_Application__c> applications) {
        List<Decimal> salaries = new List<Decimal>();
        
        // Collect all non-null salaries
        for (Job_Application__c app : applications) {
            if (app.Salary__c != null && app.Salary__c > 0) {
                salaries.add(app.Salary__c);
            }
        }
        
        Map<String, Object> salaryData = new Map<String, Object>();
        
        if (salaries.isEmpty()) {
            salaryData.put('averageSalary', 0);
            salaryData.put('highestSalary', 0);
            salaryData.put('minSalary', 0);
            salaryData.put('maxSalary', 0);
        } else {
            // Calculate average
            Decimal total = 0;
            Decimal min = salaries[0];
            Decimal max = salaries[0];
            
            for (Decimal salary : salaries) {
                total += salary;
                if (salary < min) min = salary;
                if (salary > max) max = salary;
            }
            
            salaryData.put('averageSalary', total / salaries.size());
            salaryData.put('highestSalary', max);
            salaryData.put('minSalary', min);
            salaryData.put('maxSalary', max);
        }
        
        return salaryData;
    }
    
    /**
     * @description Gets application trends over time
     * @param timeframe Number of months to analyze
     * @return List of trend data points
     */
    @AuraEnabled(cacheable=true)
    public static List<Map<String, Object>> getApplicationTrends(Integer timeframe) {
        try {
            if (timeframe == null || timeframe <= 0) {
                timeframe = 6; // Default to 6 months
            }
            
            Date startDate = Date.today().toStartOfMonth().addMonths(1 - timeframe);
            
            List<Job_Application__c> applications = [
                SELECT Id, Application_Date__c, Status__c, CreatedDate
                FROM Job_Application__c
                WHERE OwnerId = :UserInfo.getUserId()
                AND (Application_Date__c >= :startDate OR CreatedDate >= :startDate)
                ORDER BY Application_Date__c ASC
            ];
            
            // Seed every month so quiet months show as zero instead of disappearing
            Map<String, Integer> monthlyData = new Map<String, Integer>();
            for (Integer i = timeframe - 1; i >= 0; i--) {
                monthlyData.put(toMonthKey(Date.today().toStartOfMonth().addMonths(-i)), 0);
            }
            
            for (Job_Application__c app : applications) {
                Date appDate = app.Application_Date__c != null ? app.Application_Date__c : app.CreatedDate.date();
                String monthKey = toMonthKey(appDate);
                if (monthlyData.containsKey(monthKey)) {
                    monthlyData.put(monthKey, monthlyData.get(monthKey) + 1);
                }
            }
            
            // Convert to list format, oldest first
            List<String> monthKeys = new List<String>(monthlyData.keySet());
            monthKeys.sort();
            List<Map<String, Object>> trends = new List<Map<String, Object>>();
            for (String monthKey : monthKeys) {
                trends.add(new Map<String, Object>{
                    'month' => monthKey,
                    'count' => monthlyData.get(monthKey)
                });
            }
            
            return trends;
            
        } catch (Exception e) {
            System.debug(LoggingLevel.ERROR, 'Error in getApplicationTrends: ' + e.getMessage());
            throw new AuraHandledException('Failed to load trend data: ' + e.getMessage());
        }
    }
    
    /**
     * @description Gets performance metrics for a specific time period
     * @param startDate Start date for analysis
     * @param endDate End date for analysis
     * @return Map containing performance metrics
     */
    @AuraEnabled(cacheable=true)
    public static Map<String, Object> getPerformanceMetrics(Date startDate, Date endDate) {
        try {
            if (startDate == null) {
                startDate = Date.today().addMonths(-3);
            }
            if (endDate == null) {
                endDate = Date.today();
            }
            
            List<Job_Application__c> applications = [
                SELECT Id, Status__c, Application_Date__c, Salary__c
                FROM Job_Application__c
                WHERE OwnerId = :UserInfo.getUserId()
                AND Application_Date__c >= :startDate
                AND Application_Date__c <= :endDate
            ];
            
            Map<String, Object> metrics = new Map<String, Object>();
            
            metrics.put('totalApplications', applications.size());
            metrics.put('interviewRate', calculateInterviewRate(applications));
            metrics.put('successRate', calculateSuccessRate(applications));
            // Response dates are not recorded, so there is no honest value to report yet
            metrics.put('averageResponseTime', null);
            
            return metrics;
            
        } catch (Exception e) {
            System.debug(LoggingLevel.ERROR, 'Error in getPerformanceMetrics: ' + e.getMessage());
            throw new AuraHandledException('Failed to load performance metrics: ' + e.getMessage());
        }
    }
    
    private static String toMonthKey(Date value) {
        return value.year() + '-' + String.valueOf(value.month()).leftPad(2, '0');
    }

    /**
     * @description What needs attention next: follow-ups that are overdue or due soon, interviews
     *              this week, and submitted applications that have gone quiet
     * @return Action items sorted by date, each with id, type, title, subtitle, dueDate, isOverdue
     */
    @AuraEnabled(cacheable=true)
    public static List<Map<String, Object>> getActionItems() {
        try {
            Id currentUser = UserInfo.getUserId();
            Date today = Date.today();
            Date windowEnd = today.addDays(ACTION_WINDOW_DAYS);
            Date staleBefore = today.addDays(-STALE_AFTER_DAYS);
            Map<String, List<Map<String, Object>>> itemsByDate = new Map<String, List<Map<String, Object>>>();

            for (Job_Application__c app : [
                SELECT Id, Company_Name__c, Position_Title__c, Follow_Up_Date__c
                FROM Job_Application__c
                WHERE OwnerId = :currentUser
                AND Status__c NOT IN ('Accepted', 'Closed')
                AND Follow_Up_Date__c != null
                AND Follow_Up_Date__c <= :windowEnd
                ORDER BY Follow_Up_Date__c ASC
                LIMIT 20
            ]) {
                addActionItem(itemsByDate, 'followUp', app, app.Follow_Up_Date__c, app.Follow_Up_Date__c < today);
            }

            for (Job_Application__c app : [
                SELECT Id, Company_Name__c, Position_Title__c, Application_Date__c
                FROM Job_Application__c
                WHERE OwnerId = :currentUser
                AND Status__c = 'Applied'
                AND Follow_Up_Date__c = null
                AND Application_Date__c <= :staleBefore
                ORDER BY Application_Date__c DESC
                LIMIT 10
            ]) {
                addActionItem(itemsByDate, 'stale', app, app.Application_Date__c, false);
            }

            Map<Id, Event> interviews = new Map<Id, Event>([
                SELECT Id, WhatId, StartDateTime
                FROM Event
                WHERE OwnerId = :currentUser
                AND What.Type = 'Job_Application__c'
                AND StartDateTime >= :Datetime.now()
                AND StartDateTime < :Datetime.newInstance(windowEnd.addDays(1), Time.newInstance(0, 0, 0, 0))
                ORDER BY StartDateTime ASC
                LIMIT 20
            ]);
            Set<Id> interviewAppIds = new Set<Id>();
            for (Event interview : interviews.values()) {
                interviewAppIds.add(interview.WhatId);
            }
            Map<Id, Job_Application__c> interviewApps = new Map<Id, Job_Application__c>([
                SELECT Id, Company_Name__c, Position_Title__c
                FROM Job_Application__c
                WHERE Id IN :interviewAppIds
            ]);
            for (Event interview : interviews.values()) {
                if (interviewApps.containsKey(interview.WhatId)) {
                    addActionItem(itemsByDate, 'interview', interviewApps.get(interview.WhatId),
                        interview.StartDateTime.date(), false);
                }
            }

            List<String> dates = new List<String>(itemsByDate.keySet());
            dates.sort();
            List<Map<String, Object>> items = new List<Map<String, Object>>();
            for (String dateKey : dates) {
                items.addAll(itemsByDate.get(dateKey));
            }
            return items;

        } catch (Exception e) {
            System.debug(LoggingLevel.ERROR, 'Error in getActionItems: ' + e.getMessage());
            throw new AuraHandledException('Failed to load action items: ' + e.getMessage());
        }
    }

    private static void addActionItem(Map<String, List<Map<String, Object>>> itemsByDate, String type,
                                      Job_Application__c app, Date dueDate, Boolean isOverdue) {
        String dateKey = String.valueOf(dueDate);
        if (!itemsByDate.containsKey(dateKey)) {
            itemsByDate.put(dateKey, new List<Map<String, Object>>());
        }
        itemsByDate.get(dateKey).add(new Map<String, Object>{
            'id' => app.Id,
            'type' => type,
            'title' => app.Company_Name__c,
            'subtitle' => app.Position_Title__c,
            'dueDate' => dueDate,
            'isOverdue' => isOverdue
        });
    }

    /**
     * @description Statistics for the jobApplicationDashboard component
     * @param timeframeDays Number of days to look back, or 'all'
     * @return Totals, salary range, status counts and most-applied-to companies
     */
    @AuraEnabled(cacheable=true)
    public static Map<String, Object> getJobApplicationStats(String timeframeDays) {
        try {
            Datetime since = String.isNotBlank(timeframeDays) && timeframeDays.isNumeric()
                ? Datetime.now().addDays(-Integer.valueOf(timeframeDays))
                : Datetime.newInstance(1970, 1, 1);

            List<Job_Application__c> applications = [
                SELECT Id, Company_Name__c, Status__c, Salary__c
                FROM Job_Application__c
                WHERE OwnerId = :UserInfo.getUserId()
                AND CreatedDate >= :since
            ];

            Map<String, Integer> statusCounts = new Map<String, Integer>();
            Map<String, Integer> companyCounts = new Map<String, Integer>();
            Integer responses = 0;
            for (Job_Application__c app : applications) {
                Integer statusCount = statusCounts.get(app.Status__c);
                statusCounts.put(app.Status__c, statusCount == null ? 1 : statusCount + 1);
                Integer companyCount = companyCounts.get(app.Company_Name__c);
                companyCounts.put(app.Company_Name__c, companyCount == null ? 1 : companyCount + 1);
                if (app.Status__c == 'Interviewing' || app.Status__c == 'Negotiating' || app.Status__c == 'Accepted') {
                    responses++;
                }
            }

            Map<String, Object> stats = getSalaryAnalytics(applications);
            stats.put('totalApplications', applications.size());
            stats.put('statusBreakdown', statusCounts);
            // Reaching the interview stage is the only response this data model records
            stats.put('responsesReceived', responses);
            stats.put('interviewsScheduled', responses);
            stats.put('topCompanies', getTopCompanies(companyCounts, 5));
            return stats;

        } catch (Exception e) {
            System.debug(LoggingLevel.ERROR, 'Error in getJobApplicationStats: ' + e.getMessage());
            throw new AuraHandledException('Failed to load statistics: ' + e.getMessage());
        }
    }

    private static List<Map<String, Object>> getTopCompanies(Map<String, Integer> companyCounts, Integer maxCount) {
        List<Map<String, Object>> top = new List<Map<String, Object>>();
        Map<String, Integer> remaining = companyCounts.clone();
        while (top.size() < maxCount && !remaining.isEmpty()) {
            String best;
            for (String company : remaining.keySet()) {
                if (best == null || remaining.get(company) > remaining.get(best)) best = company;
            }
            top.add(new Map<String, Object>{ 'name' => best, 'count' => remaining.remove(best) });
        }
        return top;
    }

    /**
     * @description Most recently modified applications for the current user
     * @param limitCount Number of records to return (default 5, max 50)
     */
    @AuraEnabled(cacheable=true)
    public static List<Job_Application__c> getRecentApplications(Integer limitCount) {
        Integer maxRows = limitCount == null || limitCount < 1 ? 5 : Math.min(limitCount, 50);
        return [
            SELECT Id, Name, Company_Name__c, Position_Title__c, Status__c, Salary__c, Application_Date__c
            FROM Job_Application__c
            WHERE OwnerId = :UserInfo.getUserId()
            ORDER BY LastModifiedDate DESC
            LIMIT :maxRows
        ];
    }

    /**
     * @description Gets paginated job applications for dashboard list views.
     *              Prevents governor limit issues with large data volumes.
     * @param pageSize Number of records per page (default 10, max 50)
     * @param pageNumber 1-based page number
     * @param statusFilter Optional status to filter by
     * @return Map with keys: records (List), totalRecords (Integer), 
     *         totalPages (Integer), currentPage (Integer)
     */
    @AuraEnabled(cacheable=true)
    public static Map<String, Object> getApplicationsPaginated(Integer pageSize, Integer pageNumber, String statusFilter) {
        try {
            // Enforce safe defaults and limits
            if (pageSize == null || pageSize < 1) pageSize = 10;
            if (pageSize > 50) pageSize = 50;
            if (pageNumber == null || pageNumber < 1) pageNumber = 1;
            Integer offset = (pageNumber - 1) * pageSize;

            // Get total count for pagination metadata
            Integer totalRecords;
            List<Job_Application__c> records;

            if (String.isNotBlank(statusFilter)) {
                totalRecords = [
                    SELECT COUNT()
                    FROM Job_Application__c
                    WHERE OwnerId = :UserInfo.getUserId()
                    AND Status__c = :statusFilter
                ];
                records = [
                    SELECT Id, Name, Company_Name__c, Position_Title__c, Status__c,
                           Application_Date__c, Salary__c, LastModifiedDate
                    FROM Job_Application__c
                    WHERE OwnerId = :UserInfo.getUserId()
                    AND Status__c = :statusFilter
                    ORDER BY LastModifiedDate DESC
                    LIMIT :pageSize
                    OFFSET :offset
                ];
            } else {
                totalRecords = [
                    SELECT COUNT()
                    FROM Job_Application__c
                    WHERE OwnerId = :UserInfo.getUserId()
                ];
                records = [
                    SELECT Id, Name, Company_Name__c, Position_Title__c, Status__c,
                           Application_Date__c, Salary__c, LastModifiedDate
                    FROM Job_Application__c
                    WHERE OwnerId = :UserInfo.getUserId()
                    ORDER BY LastModifiedDate DESC
                    LIMIT :pageSize
                    OFFSET :offset
                ];
            }

            Integer totalPages = (Integer) Math.ceil((Decimal) totalRecords / pageSize);

            Map<String, Object> result = new Map<String, Object>();
            result.put('records', records);
            result.put('totalRecords', totalRecords);
            result.put('totalPages', totalPages);
            result.put('currentPage', pageNumber);
            result.put('pageSize', pageSize);
            result.put('hasNext', pageNumber < totalPages);
            result.put('hasPrevious', pageNumber > 1);
            return result;

        } catch (Exception e) {
            System.debug(LoggingLevel.ERROR, 'Error in getApplicationsPaginated: ' + e.getMessage());
            throw new AuraHandledException('Failed to load applications: ' + e.getMessage());
        }
    }
}