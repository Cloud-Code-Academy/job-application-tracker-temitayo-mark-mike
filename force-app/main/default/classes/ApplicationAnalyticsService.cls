/**
 * @description Service class for providing job application analytics data
 * @author Temitayo Oluwalade
 * @date 2024
 */
public with sharing class ApplicationAnalyticsService {
    
    // Picklist values in the order an application moves through them
    private static final List<String> STATUS_ORDER = new List<String>{
        'Saved', 'Applying', 'Applied', 'Interviewing', 'Negotiating', 'Accepted', 'Closed'
    };
    // Not sent to an employer yet, so these can't count for or against a conversion rate
    private static final Set<String> UNSUBMITTED_STATUSES = new Set<String>{ 'Saved', 'Applying' };
    private static final Set<String> INTERVIEW_STATUSES = new Set<String>{ 'Interviewing', 'Negotiating', 'Accepted' };
    private static final Set<String> FINISHED_STATUSES = new Set<String>{ 'Accepted', 'Closed' };
    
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
            analytics.put('submittedApplications', countSubmitted(applications));
            analytics.put('interviewCount', countInterviews(applications));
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
     * @description Counts applications that have actually been sent to an employer
     * @param applications List of job applications
     * @return Number of submitted applications
     */
    private static Integer countSubmitted(List<Job_Application__c> applications) {
        Integer count = 0;
        for (Job_Application__c app : applications) {
            if (!UNSUBMITTED_STATUSES.contains(app.Status__c)) {
                count++;
            }
        }
        return count;
    }
    
    /**
     * @description Counts applications currently at interview stage or beyond
     * @param applications List of job applications
     * @return Number of applications that reached an interview
     */
    private static Integer countInterviews(List<Job_Application__c> applications) {
        Integer count = 0;
        for (Job_Application__c app : applications) {
            if (INTERVIEW_STATUSES.contains(app.Status__c)) {
                count++;
            }
        }
        return count;
    }
    
    /**
     * @description Calculates interview rate as a percentage of submitted applications
     * @param applications List of job applications
     * @return Interview rate as percentage
     */
    private static Decimal calculateInterviewRate(List<Job_Application__c> applications) {
        Integer submitted = countSubmitted(applications);
        if (submitted == 0) {
            return 0;
        }
        
        return (Decimal.valueOf(countInterviews(applications)) / submitted) * 100;
    }
    
    /**
     * @description Calculates success rate as a percentage of submitted applications
     * @param applications List of job applications
     * @return Success rate as percentage
     */
    private static Decimal calculateSuccessRate(List<Job_Application__c> applications) {
        Integer submitted = countSubmitted(applications);
        if (submitted == 0) {
            return 0;
        }
        
        Integer successCount = 0;
        for (Job_Application__c app : applications) {
            if (app.Status__c == 'Accepted') {
                successCount++;
            }
        }
        
        return (Decimal.valueOf(successCount) / submitted) * 100;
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
            if (statusCounts.containsKey(status)) {
                breakdown.add(new Map<String, Object>{
                    'label' => status,
                    'count' => statusCounts.remove(status)
                });
            }
        }
        // Keep any status added to the picklist later, so counts still add up to the total
        for (String status : statusCounts.keySet()) {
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
            
            Date startDate = Date.today().addMonths(-timeframe);
            
            List<Job_Application__c> applications = [
                SELECT Id, Application_Date__c, Status__c, CreatedDate
                FROM Job_Application__c
                WHERE OwnerId = :UserInfo.getUserId()
                AND (Application_Date__c >= :startDate OR CreatedDate >= :startDate)
                ORDER BY Application_Date__c ASC
            ];
            
            // Group by month
            Map<String, Integer> monthlyData = new Map<String, Integer>();
            
            for (Job_Application__c app : applications) {
                Date appDate = app.Application_Date__c != null ? app.Application_Date__c : app.CreatedDate.date();
                String monthKey = appDate.year() + '-' + String.valueOf(appDate.month()).leftPad(2, '0');
                
                monthlyData.put(monthKey, monthlyData.containsKey(monthKey) ? monthlyData.get(monthKey) + 1 : 1);
            }
            
            // Convert to list format
            List<Map<String, Object>> trends = new List<Map<String, Object>>();
            for (String monthKey : monthlyData.keySet()) {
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
    
    /**
     * @description Calculates average response time (placeholder implementation)
     * @param applications List of job applications
     * @return Average response time in days
     */
    private static Decimal calculateAverageResponseTime(List<Job_Application__c> applications) {
        // This is a simplified implementation
        // In a real scenario, you'd track when responses were received
        return 7.5; // Placeholder: 7.5 days average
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
     * @description Gets the summary shown on the job application dashboard
     * @param timeframeDays Number of days to look back, or 'all' for every application
     * @return Map of totals, salary range, status counts and most frequent companies
     */
    @AuraEnabled(cacheable=true)
    public static Map<String, Object> getJobApplicationStats(String timeframeDays) {
        try {
            Datetime since = Datetime.newInstance(1970, 1, 1);
            if (String.isNotBlank(timeframeDays) && timeframeDays.isNumeric()) {
                since = Datetime.now().addDays(-Integer.valueOf(timeframeDays));
            }
            
            List<Job_Application__c> applications = [
                SELECT Id, Company_Name__c, Status__c, Salary__c
                FROM Job_Application__c
                WHERE OwnerId = :UserInfo.getUserId()
                AND CreatedDate >= :since
            ];
            
            Map<String, Object> stats = getSalaryAnalytics(applications);
            stats.put('totalApplications', applications.size());
            stats.put('activeApplications', getActiveApplicationsCount(applications));
            stats.put('submittedApplications', countSubmitted(applications));
            stats.put('interviewRate', calculateInterviewRate(applications));
            stats.put('statusBreakdown', getStatusBreakdown(applications));
            stats.put('topCompanies', getTopCompanies(applications, 5));
            return stats;
            
        } catch (Exception e) {
            System.debug(LoggingLevel.ERROR, 'Error in getJobApplicationStats: ' + e.getMessage());
            throw new AuraHandledException('Failed to load dashboard statistics: ' + e.getMessage());
        }
    }
    
    /**
     * @description Gets the current user's most recently updated applications
     * @param limitCount Number of records to return (default 5, max 50)
     * @return List of job applications, newest change first
     */
    @AuraEnabled(cacheable=true)
    public static List<Job_Application__c> getRecentApplications(Integer limitCount) {
        Integer maxRecords = limitCount == null || limitCount < 1 ? 5 : Math.min(limitCount, 50);
        return [
            SELECT Id, Name, Company_Name__c, Position_Title__c, Status__c,
                   Salary__c, Application_Date__c, LastModifiedDate
            FROM Job_Application__c
            WHERE OwnerId = :UserInfo.getUserId()
            ORDER BY LastModifiedDate DESC
            LIMIT :maxRecords
        ];
    }
    
    /**
     * @description Gets open applications, used to pick a job to schedule for or compare
     * @return List of applications that are not accepted or closed
     */
    @AuraEnabled(cacheable=true)
    public static List<Job_Application__c> getOpenApplications() {
        return [
            SELECT Id, Company_Name__c, Position_Title__c, Status__c, Salary__c
            FROM Job_Application__c
            WHERE OwnerId = :UserInfo.getUserId()
            AND Status__c NOT IN :FINISHED_STATUSES
            ORDER BY LastModifiedDate DESC
            LIMIT 100
        ];
    }
    
    /**
     * @description Gets overdue and upcoming follow-ups on open applications, oldest first
     * @param daysAhead How many days ahead to look (default 7). Overdue follow-ups always show.
     * @return List of applications that need a follow-up
     */
    @AuraEnabled(cacheable=true)
    public static List<Job_Application__c> getUpcomingFollowUps(Integer daysAhead) {
        Date cutoff = Date.today().addDays(daysAhead == null || daysAhead < 0 ? 7 : daysAhead);
        return [
            SELECT Id, Company_Name__c, Position_Title__c, Status__c, Follow_Up_Date__c, Next_Steps__c
            FROM Job_Application__c
            WHERE OwnerId = :UserInfo.getUserId()
            AND Follow_Up_Date__c != null
            AND Follow_Up_Date__c <= :cutoff
            AND Status__c NOT IN :FINISHED_STATUSES
            ORDER BY Follow_Up_Date__c ASC
            LIMIT 20
        ];
    }
    
    /**
     * @description Finds the companies with the most applications
     * @param applications List of job applications
     * @param maxCompanies Maximum number of companies to return
     * @return List of maps with name and count, highest count first
     */
    private static List<Map<String, Object>> getTopCompanies(List<Job_Application__c> applications, Integer maxCompanies) {
        Map<String, Integer> counts = new Map<String, Integer>();
        for (Job_Application__c app : applications) {
            Integer current = counts.get(app.Company_Name__c);
            counts.put(app.Company_Name__c, current == null ? 1 : current + 1);
        }
        
        List<Map<String, Object>> companies = new List<Map<String, Object>>();
        while (!counts.isEmpty() && companies.size() < maxCompanies) {
            String topName;
            Integer topCount = 0;
            for (String company : counts.keySet()) {
                if (counts.get(company) > topCount) {
                    topName = company;
                    topCount = counts.get(company);
                }
            }
            companies.add(new Map<String, Object>{ 'name' => topName, 'count' => topCount });
            counts.remove(topName);
        }
        return companies;
    }
}
