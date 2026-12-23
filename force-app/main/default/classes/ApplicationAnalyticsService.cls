/**
 * @description Service class for providing job application analytics data
 * @author Temitayo Oluwalade
 * @date 2024
 */
public with sharing class ApplicationAnalyticsService {
    
    // Every value of Status__c, in pipeline order
    private static final List<String> STATUS_ORDER = new List<String>{
        'Saved', 'Applying', 'Applied', 'Interviewing', 'Negotiating', 'Accepted', 'Closed'
    };
    private static final Set<String> INTERVIEW_STATUSES = new Set<String>{
        'Interviewing', 'Negotiating', 'Accepted'
    };
    private static final Set<String> DRAFT_STATUSES = new Set<String>{ 'Saved', 'Applying' };
    private static final Integer FOLLOW_UP_WINDOW_DAYS = 7;
    private static final Integer MAX_LIST_SIZE = 50;
    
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
            analytics.put('submittedApplications', getSubmittedCount(applications));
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
     * @description Counts applications that have been sent to an employer
     * @param applications List of job applications
     * @return Number of applications past the Saved and Applying stages
     */
    private static Integer getSubmittedCount(List<Job_Application__c> applications) {
        Integer count = 0;
        for (Job_Application__c app : applications) {
            if (!DRAFT_STATUSES.contains(app.Status__c)) {
                count++;
            }
        }
        return count;
    }
    
    /**
     * @description Calculates the share of submitted applications that reached an interview
     * @param applications List of job applications
     * @return Interview rate as percentage
     */
    private static Decimal calculateInterviewRate(List<Job_Application__c> applications) {
        return percentOfSubmitted(applications, INTERVIEW_STATUSES);
    }
    
    /**
     * @description Calculates the share of submitted applications that were accepted
     * @param applications List of job applications
     * @return Success rate as percentage
     */
    private static Decimal calculateSuccessRate(List<Job_Application__c> applications) {
        return percentOfSubmitted(applications, new Set<String>{ 'Accepted' });
    }
    
    // Drafts can't lead to an interview yet, so counting them would understate the rates
    private static Decimal percentOfSubmitted(List<Job_Application__c> applications, Set<String> statuses) {
        Integer submitted = getSubmittedCount(applications);
        if (submitted == 0) {
            return 0;
        }
        
        Integer matches = 0;
        for (Job_Application__c app : applications) {
            if (statuses.contains(app.Status__c)) {
                matches++;
            }
        }
        return (Decimal.valueOf(matches) / submitted) * 100;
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
            // Response dates aren't tracked, so report "unknown" instead of an invented figure
            metrics.put('averageResponseTime', null);
            
            return metrics;
            
        } catch (Exception e) {
            System.debug(LoggingLevel.ERROR, 'Error in getPerformanceMetrics: ' + e.getMessage());
            throw new AuraHandledException('Failed to load performance metrics: ' + e.getMessage());
        }
    }
    
    /**
     * @description Gets the statistics shown on the job application dashboard
     * @param timeframeDays Number of days to look back, or 'all' for no limit
     * @return Map with totals, salary range, status counts and top companies
     */
    @AuraEnabled(cacheable=true)
    public static Map<String, Object> getJobApplicationStats(String timeframeDays) {
        try {
            Datetime createdAfter = Datetime.newInstance(1900, 1, 1);
            if (String.isNotBlank(timeframeDays) && timeframeDays != 'all') {
                createdAfter = Datetime.now().addDays(-Integer.valueOf(timeframeDays));
            }
            
            List<Job_Application__c> applications = [
                SELECT Id, Company_Name__c, Status__c, Salary__c
                FROM Job_Application__c
                WHERE OwnerId = :UserInfo.getUserId()
                AND CreatedDate >= :createdAfter
            ];
            
            Map<String, Integer> statusCounts = new Map<String, Integer>();
            Map<String, Integer> companyCounts = new Map<String, Integer>();
            Integer interviews = 0;
            
            for (Job_Application__c app : applications) {
                increment(statusCounts, app.Status__c);
                if (String.isNotBlank(app.Company_Name__c)) {
                    increment(companyCounts, app.Company_Name__c);
                }
                if (INTERVIEW_STATUSES.contains(app.Status__c)) {
                    interviews++;
                }
            }
            
            Map<String, Object> stats = getSalaryAnalytics(applications);
            stats.put('totalApplications', applications.size());
            stats.put('activeApplications', getActiveApplicationsCount(applications));
            stats.put('submittedApplications', getSubmittedCount(applications));
            stats.put('interviewsScheduled', interviews);
            stats.put('statusBreakdown', statusCounts);
            stats.put('topCompanies', getTopCompanies(companyCounts, 5));
            return stats;
            
        } catch (Exception e) {
            System.debug(LoggingLevel.ERROR, 'Error in getJobApplicationStats: ' + e.getMessage());
            throw new AuraHandledException('Failed to load dashboard statistics: ' + e.getMessage());
        }
    }
    
    /**
     * @description Gets the current user's most recently updated applications
     * @param limitCount Maximum records to return (default 5, max 50)
     * @return List of job applications
     */
    @AuraEnabled(cacheable=true)
    public static List<Job_Application__c> getRecentApplications(Integer limitCount) {
        Integer recordLimit = limitCount == null || limitCount < 1 ? 5 : Math.min(limitCount, MAX_LIST_SIZE);
        return [
            SELECT Id, Name, Company_Name__c, Position_Title__c, Status__c, Salary__c, Application_Date__c
            FROM Job_Application__c
            WHERE OwnerId = :UserInfo.getUserId()
            ORDER BY LastModifiedDate DESC
            LIMIT :recordLimit
        ];
    }
    
    /**
     * @description Gets open applications whose follow-up date is overdue or due within a week
     * @return List of job applications, most overdue first
     */
    @AuraEnabled(cacheable=true)
    public static List<Job_Application__c> getFollowUps() {
        Date windowEnd = Date.today().addDays(FOLLOW_UP_WINDOW_DAYS);
        return [
            SELECT Id, Company_Name__c, Position_Title__c, Status__c, Follow_Up_Date__c
            FROM Job_Application__c
            WHERE OwnerId = :UserInfo.getUserId()
            AND Follow_Up_Date__c != null
            AND Follow_Up_Date__c <= :windowEnd
            AND Status__c NOT IN ('Accepted', 'Closed')
            ORDER BY Follow_Up_Date__c ASC
            LIMIT 10
        ];
    }
    
    /**
     * @description Gets open applications that have a salary, for comparing take-home pay
     * @return List of job applications, most recently updated first
     */
    @AuraEnabled(cacheable=true)
    public static List<Job_Application__c> getApplicationsWithSalary() {
        return [
            SELECT Id, Company_Name__c, Position_Title__c, Status__c, Salary__c
            FROM Job_Application__c
            WHERE OwnerId = :UserInfo.getUserId()
            AND Salary__c > 0
            AND Status__c NOT IN ('Accepted', 'Closed')
            ORDER BY LastModifiedDate DESC
            LIMIT :MAX_LIST_SIZE
        ];
    }
    
    private static void increment(Map<String, Integer> counts, String key) {
        counts.put(key, counts.containsKey(key) ? counts.get(key) + 1 : 1);
    }
    
    /**
     * @description Picks the companies with the most applications
     * @param companyCounts Application count per company
     * @param maxCompanies Maximum companies to return
     * @return List of name/count maps, highest count first
     */
    private static List<Map<String, Object>> getTopCompanies(Map<String, Integer> companyCounts, Integer maxCompanies) {
        Map<Integer, List<String>> companiesByCount = new Map<Integer, List<String>>();
        for (String company : companyCounts.keySet()) {
            Integer count = companyCounts.get(company);
            if (!companiesByCount.containsKey(count)) {
                companiesByCount.put(count, new List<String>());
            }
            companiesByCount.get(count).add(company);
        }
        
        List<Integer> counts = new List<Integer>(companiesByCount.keySet());
        counts.sort();
        
        List<Map<String, Object>> topCompanies = new List<Map<String, Object>>();
        for (Integer i = counts.size() - 1; i >= 0; i--) {
            List<String> companies = companiesByCount.get(counts[i]);
            companies.sort();
            for (String company : companies) {
                if (topCompanies.size() == maxCompanies) {
                    return topCompanies;
                }
                topCompanies.add(new Map<String, Object>{ 'name' => company, 'count' => counts[i] });
            }
        }
        return topCompanies;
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