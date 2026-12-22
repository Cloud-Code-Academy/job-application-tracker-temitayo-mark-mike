/**
 * @description Measures how long applications take to reach each stage, using the
 *              field history already tracked on Job_Application__c.Status__c.
 *              Returns null (not a guess) when there is nothing to measure.
 */
public inherited sharing class ApplicationVelocityService {

    public static final Set<String> RESPONSE_STATUSES = new Set<String>{ 'Interviewing', 'Negotiating', 'Accepted', 'Closed' };
    public static final Set<String> INTERVIEW_STATUSES = new Set<String>{ 'Interviewing' };
    public static final Set<String> OFFER_STATUSES = new Set<String>{ 'Negotiating', 'Accepted' };

    /**
     * @description Loads status changes for the given applications, oldest first
     * @param applications Applications to inspect
     * @return List<StatusChange> Status transitions in chronological order
     */
    public static List<StatusChange> getStatusChanges(List<Job_Application__c> applications) {
        List<StatusChange> changes = new List<StatusChange>();
        if (applications.isEmpty()) {
            return changes;
        }
        for (Job_Application__History entry : [
            SELECT ParentId, NewValue, CreatedDate
            FROM Job_Application__History
            WHERE ParentId IN :applications AND Field = 'Status__c'
            ORDER BY CreatedDate ASC
            LIMIT 10000
        ]) {
            changes.add(new StatusChange(entry.ParentId, String.valueOf(entry.NewValue), entry.CreatedDate.date()));
        }
        return changes;
    }

    /**
     * @description Average days from Application Date to the first change into one of the statuses
     * @param applications Applications with Application_Date__c populated
     * @param changes Status changes in chronological order
     * @param targetStatuses Statuses that count as reaching the stage
     * @return Decimal Average days to one decimal place, or null when no application reached the stage
     */
    public static Decimal averageDaysToStatus(
        List<Job_Application__c> applications,
        List<StatusChange> changes,
        Set<String> targetStatuses
    ) {
        Map<Id, Date> firstReached = new Map<Id, Date>();
        for (StatusChange change : changes) {
            if (targetStatuses.contains(change.status) && !firstReached.containsKey(change.applicationId)) {
                firstReached.put(change.applicationId, change.changedOn);
            }
        }

        Integer totalDays = 0;
        Integer measured = 0;
        for (Job_Application__c app : applications) {
            Date reachedOn = firstReached.get(app.Id);
            if (reachedOn != null && app.Application_Date__c != null && reachedOn >= app.Application_Date__c) {
                totalDays += app.Application_Date__c.daysBetween(reachedOn);
                measured++;
            }
        }
        return measured == 0 ? null : (Decimal.valueOf(totalDays) / measured).setScale(1);
    }

    /**
     * @description One status transition
     */
    public class StatusChange {
        public Id applicationId;
        public String status;
        public Date changedOn;

        public StatusChange(Id applicationId, String status, Date changedOn) {
            this.applicationId = applicationId;
            this.status = status;
            this.changedOn = changedOn;
        }
    }
}
