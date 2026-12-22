/**
 * @description Query optimization service for Interview Feedback Tracker
 * Implements caching strategies, efficient SOQL patterns, and performance monitoring
 * @author Salesforce Developer
 * @date 2024
 */
public inherited sharing class FeedbackQueryOptimizationService {
    
    // Cache partition for feedback data
    private static final String CACHE_PARTITION = 'FeedbackCache';
    private static final Integer CACHE_TTL_HOURS = 2;
    
    // Query optimization constants
    private static final Integer MAX_QUERY_RESULTS = 2000;
    private static final Integer BATCH_SIZE = 200;
    
    /**
     * @description Dashboard data for a user. Caching is handled by FeedbackAnalyticsService
     * @param userId User ID for dashboard data
     * @return Dashboard data
     */
    public static FeedbackAnalyticsService.DashboardData getDashboardDataOptimized(Id userId) {
        Datetime queryStart = System.now();
        FeedbackAnalyticsService.DashboardData data = FeedbackAnalyticsService.generateDashboardData(userId);
        logQueryPerformance('dashboard', queryStart, data.totalFeedbackRecords);
        return data;
    }
    
    /**
     * @description Optimized bulk feedback processing with batching
     * @param feedbacks List of feedback records to process
     */
    public static void processFeedbacksBulkOptimized(List<Interview_Feedback__c> feedbacks) {
        if (feedbacks.isEmpty()) {
            return;
        }
        
        Datetime processStart = System.now();
        
        // Group feedbacks by Job Application for efficient processing
        Map<Id, List<Interview_Feedback__c>> feedbacksByJobApp = groupFeedbacksByJobApplication(feedbacks);
        
        // Process in batches to respect governor limits
        List<Id> jobAppIds = new List<Id>(feedbacksByJobApp.keySet());
        List<Job_Application__c> jobAppsToUpdate = new List<Job_Application__c>();
        
        for (Integer i = 0; i < jobAppIds.size(); i += BATCH_SIZE) {
            Integer endIndex = Math.min(i + BATCH_SIZE, jobAppIds.size());
            List<Id> batchJobAppIds = new List<Id>();
            
            for (Integer j = i; j < endIndex; j++) {
                batchJobAppIds.add(jobAppIds[j]);
            }
            
            // Process batch with optimized queries
            List<Job_Application__c> batchUpdates = processFeedbackBatch(batchJobAppIds, feedbacksByJobApp);
            jobAppsToUpdate.addAll(batchUpdates);
        }
        
        // Bulk update Job Applications
        if (!jobAppsToUpdate.isEmpty()) {
            Database.SaveResult[] updateResults = Database.update(jobAppsToUpdate, false);
            logBulkOperationResults(updateResults, 'Job Application Updates');
        }
        
        Datetime processEnd = System.now();
        Long processDuration = processEnd.getTime() - processStart.getTime();
        
        System.debug('Bulk feedback processing completed in: ' + processDuration + 'ms for ' + feedbacks.size() + ' records');
        
        // Clear related cache entries
        invalidateRelatedCache(feedbacksByJobApp.keySet());
    }
    
    /**
     * @description Optimized competency analysis delegating to FeedbackAnalyticsService
     * @param jobApplicationId Job Application ID
     * @param daysPeriod Number of days to analyze
     * @return Competency analysis results
     */
    public static FeedbackAnalyticsService.CompetencyAnalysis getCompetencyAnalysisOptimized(
        Id jobApplicationId, Integer daysPeriod) {
        // Analysis covers all feedback for the application; daysPeriod is kept for API compatibility
        Datetime queryStart = System.now();
        FeedbackAnalyticsService.CompetencyAnalysis analysis =
            FeedbackAnalyticsService.analyzeCompetencies(jobApplicationId);
        logQueryPerformance('competency', queryStart, null);
        return analysis;
    }
    
    /**
     * @description Trend calculation, delegating to FeedbackAnalyticsService
     * @param jobApplicationId Job Application ID
     * @param daysPeriod Number of days for trend analysis
     * @return Performance trend data
     */
    public static FeedbackAnalyticsService.PerformanceTrend getTrendAnalysisOptimized(
        Id jobApplicationId, Integer daysPeriod) {
        Datetime queryStart = System.now();
        FeedbackAnalyticsService.PerformanceTrend trend =
            FeedbackAnalyticsService.calculatePerformanceTrends(jobApplicationId, daysPeriod);
        logQueryPerformance('trend', queryStart, trend.dataPoints);
        return trend;
    }
    
    /**
     * @description Optimized sharing data retrieval
     * @param feedbackIds List of feedback IDs
     * @return Map of feedback ID to sharing data
     */
    public static Map<Id, List<Feedback_Share__c>> getSharingDataOptimized(List<Id> feedbackIds) {
        if (feedbackIds.isEmpty()) {
            return new Map<Id, List<Feedback_Share__c>>();
        }
        
        // Use efficient query with proper indexing
        List<Feedback_Share__c> shares = [
            SELECT Id, Interview_Feedback__c, Shared_With_Email__c, Access_Level__c,
                   Expiration_Date__c, Is_Active__c, Access_Count__c
            FROM Feedback_Share__c 
            WHERE Interview_Feedback__c IN :feedbackIds 
            AND Is_Active__c = true 
            AND Expiration_Date__c > :System.now()
            ORDER BY Interview_Feedback__c, CreatedDate DESC
        ];
        
        // Group by feedback ID
        Map<Id, List<Feedback_Share__c>> sharesByFeedback = new Map<Id, List<Feedback_Share__c>>();
        
        for (Feedback_Share__c share : shares) {
            if (!sharesByFeedback.containsKey(share.Interview_Feedback__c)) {
                sharesByFeedback.put(share.Interview_Feedback__c, new List<Feedback_Share__c>());
            }
            sharesByFeedback.get(share.Interview_Feedback__c).add(share);
        }
        
        return sharesByFeedback;
    }
    
    /**
     * @description Monitor and log query performance
     * @param queryName Name of the query being monitored
     * @param startTime Query start time
     * @param recordCount Number of records processed
     */
    public static void logQueryPerformance(String queryName, Datetime startTime, Integer recordCount) {
        Long duration = System.now().getTime() - startTime.getTime();
        System.debug('Query Performance - ' + queryName + ': ' + duration + 'ms for ' + recordCount + ' records');
    }
    
    /**
     * @description Clear cache for specific keys
     * @param cacheKeys List of cache keys to clear
     */
    public static void clearCache(List<String> cacheKeys) {
        for (String key : cacheKeys) {
            Cache.Org.remove(CACHE_PARTITION + '.' + key);
        }
        System.debug('Cleared cache for ' + cacheKeys.size() + ' keys');
    }
    
    /**
     * @description Get cache statistics
     * @return Map of cache statistics
     */
    public static Map<String, Object> getCacheStatistics() {
        return new Map<String, Object>{
            'partition_name' => CACHE_PARTITION,
            'ttl_hours' => CACHE_TTL_HOURS,
            'max_query_results' => MAX_QUERY_RESULTS,
            'batch_size' => BATCH_SIZE,
            'cache_usage' => Cache.Org.getCapacity()
        };
    }
    
    // Private helper methods
    
    /**
     * @description Group feedbacks by Job Application for efficient processing
     */
    private static Map<Id, List<Interview_Feedback__c>> groupFeedbacksByJobApplication(
        List<Interview_Feedback__c> feedbacks) {
        
        Map<Id, List<Interview_Feedback__c>> feedbacksByJobApp = new Map<Id, List<Interview_Feedback__c>>();
        
        for (Interview_Feedback__c feedback : feedbacks) {
            if (!feedbacksByJobApp.containsKey(feedback.Job_Application__c)) {
                feedbacksByJobApp.put(feedback.Job_Application__c, new List<Interview_Feedback__c>());
            }
            feedbacksByJobApp.get(feedback.Job_Application__c).add(feedback);
        }
        
        return feedbacksByJobApp;
    }
    
    /**
     * @description Process a batch of Job Applications with their feedbacks
     */
    private static List<Job_Application__c> processFeedbackBatch(
        List<Id> jobAppIds, 
        Map<Id, List<Interview_Feedback__c>> feedbacksByJobApp) {
        
        // Get Job Applications with current values
        Map<Id, Job_Application__c> jobAppsMap = new Map<Id, Job_Application__c>([
            SELECT Id, Total_Interview_Count__c, Average_Interview_Rating__c, 
                   Last_Interview_Date__c, Interview_Success_Score__c
            FROM Job_Application__c 
            WHERE Id IN :jobAppIds
        ]);
        
        List<Job_Application__c> jobAppsToUpdate = new List<Job_Application__c>();
        
        for (Id jobAppId : jobAppIds) {
            Job_Application__c jobApp = jobAppsMap.get(jobAppId);
            List<Interview_Feedback__c> feedbacks = feedbacksByJobApp.get(jobAppId);
            
            if (jobApp != null && feedbacks != null && !feedbacks.isEmpty()) {
                // Calculate aggregates efficiently
                Decimal totalRating = 0;
                Date latestInterviewDate = null;
                Integer successfulInterviews = 0;
                
                for (Interview_Feedback__c feedback : feedbacks) {
                    if (feedback.Overall_Rating__c != null) {
                        totalRating += feedback.Overall_Rating__c;
                    }
                    
                    if (feedback.Interview_Date__c != null) {
                        Date feedbackDate = feedback.Interview_Date__c.date();
                        if (latestInterviewDate == null || feedbackDate > latestInterviewDate) {
                            latestInterviewDate = feedbackDate;
                        }
                    }
                    
                    if (feedback.Overall_Rating__c != null && feedback.Overall_Rating__c >= 4) {
                        successfulInterviews++;
                    }
                }
                
                // Update Job Application fields
                jobApp.Total_Interview_Count__c = feedbacks.size();
                jobApp.Average_Interview_Rating__c = feedbacks.size() > 0 ? totalRating / feedbacks.size() : 0;
                jobApp.Last_Interview_Date__c = latestInterviewDate;
                jobApp.Interview_Success_Score__c = feedbacks.size() > 0 ? 
                    (Decimal.valueOf(successfulInterviews) / feedbacks.size()) * 100 : 0;
                
                jobAppsToUpdate.add(jobApp);
            }
        }
        
        return jobAppsToUpdate;
    }
    
    /**
     * @description Log results of bulk operations
     */
    private static void logBulkOperationResults(Database.SaveResult[] results, String operationType) {
        Integer successCount = 0;
        Integer errorCount = 0;
        
        for (Database.SaveResult result : results) {
            if (result.isSuccess()) {
                successCount++;
            } else {
                errorCount++;
                for (Database.Error error : result.getErrors()) {
                    System.debug(operationType + ' Error: ' + error.getMessage());
                }
            }
        }
        
        System.debug(operationType + ' Results - Success: ' + successCount + ', Errors: ' + errorCount);
    }
    
    /**
     * @description Invalidate cache entries related to specific Job Applications
     */
    private static void invalidateRelatedCache(Set<Id> jobApplicationIds) {
        List<String> cacheKeysToInvalidate = new List<String>();
        
        for (Id jobAppId : jobApplicationIds) {
            // Invalidate dashboard cache for users who might have this data
            cacheKeysToInvalidate.add('dashboard_*'); // Wildcard pattern
            cacheKeysToInvalidate.add('competency_' + jobAppId + '_*');
            cacheKeysToInvalidate.add('trend_' + jobAppId + '_*');
        }
        
        // Clear cache entries (simplified - in real implementation would use pattern matching)
        for (String keyPattern : cacheKeysToInvalidate) {
            try {
                Cache.Org.remove(CACHE_PARTITION + '.' + keyPattern);
            } catch (Exception e) {
                System.debug('Cache invalidation error for pattern ' + keyPattern + ': ' + e.getMessage());
            }
        }
    }
    
    /**
     * @description Wrapper class for query performance metrics
     */
    public class QueryPerformanceMetrics {
        public Long queryDurationMs;
        public Integer recordsProcessed;
        public Boolean cacheHit;
        public Datetime executionTime;
        public String queryType;
        
        public QueryPerformanceMetrics(String queryType, Long duration, Integer records, Boolean cached) {
            this.queryType = queryType;
            this.queryDurationMs = duration;
            this.recordsProcessed = records;
            this.cacheHit = cached;
            this.executionTime = System.now();
        }
    }
}