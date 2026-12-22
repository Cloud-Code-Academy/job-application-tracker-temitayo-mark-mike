/**
 * @description Service class for providing job application analytics data
 * @author Temitayo Oluwalade
 * @date 2024
 */
public with sharing class ApplicationAnalyticsService {
    
    // Every Status__c picklist value, in pipeline order
    private static final List<String> STATUS_ORDER = new List<String>{
        'Saved', 'Applying', 'Applied', 'Interviewing', 'Negotiating', 'Accepted', 'Closed'
    };
    private static final Set<String> INACTIVE_STATUSES = new Set<String>{ 'Accepted', 'Closed' };

    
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
     * @description Counts active applications (not yet accepted or closed)
     * @param applications List of job applications
     * @return Number of active applications
     */
    private static Integer getActiveApplicationsCount(List<Job_Application__c> applications) {
        Integer count = 0;
        for (Job_Application__c app : applications) {
            if (!INACTIVE_STATUSES.contains(app.Status__c)) {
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
            if (!statusCounts.containsKey(status)) {
                continue;
            }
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
            List<String> monthKeys = new List<String>();
            for (Integer i = 0; i < timeframe; i++) {
                String monthKey = toMonthKey(startDate.addMonths(i));
                monthKeys.add(monthKey);
                monthlyData.put(monthKey, 0);
            }
            
            for (Job_Application__c app : applications) {
                Date appDate = app.Application_Date__c != null ? app.Application_Date__c : app.CreatedDate.date();
                String monthKey = toMonthKey(appDate);
                if (monthlyData.containsKey(monthKey)) {
                    monthlyData.put(monthKey, monthlyData.get(monthKey) + 1);
                }
            }
            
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
            metrics.put('averageResponseTime', calculateAverageResponseTime(applications));
            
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
     * @description Average days from applying to the first response, from status history
     * @param applications List of job applications
     * @return Average response time in days, or null when no response has been recorded
     */
    private static Decimal calculateAverageResponseTime(List<Job_Application__c> applications) {
        return ApplicationVelocityService.averageDaysToStatus(
            applications,
            ApplicationVelocityService.getStatusChanges(applications),
            ApplicationVelocityService.RESPONSE_STATUSES
        );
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

    /**
     * @description Statistics for the jobApplicationDashboard LWC
     * @param timeframeDays Number of days to include, or 'all'
     * @return Map with totals, salary range, status counts and top companies
     */
    @AuraEnabled(cacheable=true)
    public static Map<String, Object> getJobApplicationStats(String timeframeDays) {
        try {
            Date startDate = String.isNotBlank(timeframeDays) && timeframeDays.isNumeric()
                ? Date.today().addDays(-Integer.valueOf(timeframeDays))
                : Date.newInstance(1900, 1, 1);
            Datetime startDatetime = Datetime.newInstance(startDate, Time.newInstance(0, 0, 0, 0));
            
            // Saved applications have no Application Date yet, so fall back to when they were created
            List<Job_Application__c> applications = [
                SELECT Id, Company_Name__c, Status__c, Salary__c
                FROM Job_Application__c
                WHERE OwnerId = :UserInfo.getUserId()
                AND (Application_Date__c >= :startDate
                    OR (Application_Date__c = null AND CreatedDate >= :startDatetime))
            ];
            
            Map<String, Integer> companyCounts = new Map<String, Integer>();
            Integer applied = 0;
            Integer responses = 0;
            Integer interviews = 0;
            for (Job_Application__c app : applications) {
                if (app.Company_Name__c != null) {
                    Integer seen = companyCounts.get(app.Company_Name__c);
                    companyCounts.put(app.Company_Name__c, seen == null ? 1 : seen + 1);
                }
                if (app.Status__c != 'Saved' && app.Status__c != 'Applying') {
                    applied++;
                }
                if (ApplicationVelocityService.RESPONSE_STATUSES.contains(app.Status__c)) {
                    responses++;
                    if (app.Status__c != 'Closed') {
                        interviews++;
                    }
                }
            }
            
            Map<String, Object> stats = getSalaryAnalytics(applications);
            stats.put('totalApplications', applications.size());
            stats.put('submittedApplications', applied);
            stats.put('responsesReceived', responses);
            stats.put('interviewsScheduled', interviews);
            stats.put('statusBreakdown', getStatusBreakdown(applications));
            stats.put('topCompanies', topCounts(companyCounts, 5));
            return stats;
        } catch (Exception e) {
            System.debug(LoggingLevel.ERROR, 'Error in getJobApplicationStats: ' + e.getMessage());
            throw new AuraHandledException('Failed to load statistics: ' + e.getMessage());
        }
    }

    /**
     * @description Most recently updated applications for the current user
     * @param limitCount Number of records (default 5, max 50)
     * @return List<Job_Application__c> Applications, newest change first
     */
    @AuraEnabled(cacheable=true)
    public static List<Job_Application__c> getRecentApplications(Integer limitCount) {
        Integer rowLimit = limitCount == null || limitCount < 1 ? 5 : Math.min(limitCount, 50);
        return [
            SELECT Id, Name, Company_Name__c, Position_Title__c, Status__c, Salary__c, Application_Date__c
            FROM Job_Application__c
            WHERE OwnerId = :UserInfo.getUserId()
            ORDER BY LastModifiedDate DESC
            LIMIT :rowLimit
        ];
    }

    /**
     * @description Open applications whose follow-up is overdue or due in the next seven days
     * @return List<Job_Application__c> Most urgent first
     */
    @AuraEnabled(cacheable=true)
    public static List<Job_Application__c> getFollowUps() {
        Date horizon = Date.today().addDays(7);
        return [
            SELECT Id, Company_Name__c, Position_Title__c, Status__c, Follow_Up_Date__c
            FROM Job_Application__c
            WHERE OwnerId = :UserInfo.getUserId()
            AND Follow_Up_Date__c != null
            AND Follow_Up_Date__c <= :horizon
            AND Status__c NOT IN :INACTIVE_STATUSES
            ORDER BY Follow_Up_Date__c ASC
            LIMIT 5
        ];
    }

    private static List<Map<String, Object>> topCounts(Map<String, Integer> counts, Integer maxEntries) {
        List<Integer> sizes = new List<Integer>(new Set<Integer>(counts.values()));
        sizes.sort();
        List<Map<String, Object>> result = new List<Map<String, Object>>();
        for (Integer i = sizes.size() - 1; i >= 0 && result.size() < maxEntries; i--) {
            for (String name : counts.keySet()) {
                if (counts.get(name) == sizes[i] && result.size() < maxEntries) {
                    result.add(new Map<String, Object>{ 'name' => name, 'count' => sizes[i] });
                }
            }
        }
        return result;
    }
}
