/**
 * Service class providing interview event data for the calendar integration LWC.
 * Queries standard Event records related to Job Applications.
 */
public inherited sharing class InterviewCalendarService {

    /**
     * Returns upcoming interview events for the current user.
     * @return List of upcoming events with related job application info
     */
    @AuraEnabled(cacheable=true)
    public static List<InterviewEvent> getUpcomingInterviews() {
        List<InterviewEvent> interviews = new List<InterviewEvent>();

        List<Event> events = [
            SELECT Id, Subject, StartDateTime, EndDateTime, Location,
                   Description, What.Name, WhatId
            FROM Event
            WHERE EndDateTime >= :Datetime.now()
              AND OwnerId = :UserInfo.getUserId()
              AND (What.Type = 'Job_Application__c' OR Subject LIKE '%interview%')
            ORDER BY StartDateTime ASC
            LIMIT 50
        ];

        for (Event evt : events) {
            interviews.add(new InterviewEvent(evt));
        }
        return interviews;
    }

    /**
     * Returns past interview events (last 30 days) for the current user.
     * @return List of past events
     */
    @AuraEnabled(cacheable=true)
    public static List<InterviewEvent> getPastInterviews() {
        List<InterviewEvent> interviews = new List<InterviewEvent>();

        List<Event> events = [
            SELECT Id, Subject, StartDateTime, EndDateTime, Location,
                   Description, What.Name, WhatId
            FROM Event
            WHERE EndDateTime < :Datetime.now()
              AND StartDateTime >= :Datetime.now().addDays(-30)
              AND OwnerId = :UserInfo.getUserId()
              AND (What.Type = 'Job_Application__c' OR Subject LIKE '%interview%')
            ORDER BY StartDateTime DESC
            LIMIT 20
        ];

        for (Event evt : events) {
            interviews.add(new InterviewEvent(evt));
        }
        return interviews;
    }

    /**
     * Finds the current user's calendar events that overlap a proposed time.
     * Not cacheable: availability has to be read live.
     * @param startTime Proposed start
     * @param endTime Proposed end
     * @return List of overlapping events, earliest first
     */
    @AuraEnabled
    public static List<InterviewEvent> findConflicts(Datetime startTime, Datetime endTime) {
        if (startTime == null || endTime == null || endTime <= startTime) {
            throw new AuraHandledException('A start time and a later end time are required');
        }
        List<InterviewEvent> conflicts = new List<InterviewEvent>();
        for (Event evt : [
            SELECT Id, Subject, StartDateTime, EndDateTime, Location,
                   Description, What.Name, WhatId
            FROM Event
            WHERE OwnerId = :UserInfo.getUserId()
              AND StartDateTime < :endTime
              AND EndDateTime > :startTime
            ORDER BY StartDateTime ASC
            LIMIT 10
        ]) {
            conflicts.add(new InterviewEvent(evt));
        }
        return conflicts;
    }

    /**
     * Open applications an interview can be linked to from the standalone scheduler page.
     * @return List of applications, most recently updated first
     */
    @AuraEnabled(cacheable=true)
    public static List<Job_Application__c> getOpenApplications() {
        return [
            SELECT Id, Company_Name__c, Position_Title__c, Status__c
            FROM Job_Application__c
            WHERE OwnerId = :UserInfo.getUserId()
              AND Status__c NOT IN ('Accepted', 'Closed')
            ORDER BY LastModifiedDate DESC
            LIMIT 200
        ];
    }

    /**
     * Wrapper class for serializing Event data to the LWC.
     */
    public class InterviewEvent {
        @AuraEnabled public String id;
        @AuraEnabled public String subject;
        @AuraEnabled public Datetime startTime;
        @AuraEnabled public Datetime endTime;
        @AuraEnabled public String location;
        @AuraEnabled public String description;
        @AuraEnabled public String relatedRecordName;
        @AuraEnabled public String relatedRecordId;

        public InterviewEvent(Event evt) {
            this.id = evt.Id;
            this.subject = evt.Subject;
            this.startTime = evt.StartDateTime;
            this.endTime = evt.EndDateTime;
            this.location = evt.Location;
            this.description = evt.Description;
            this.relatedRecordName = evt.What != null ? evt.What.Name : null;
            this.relatedRecordId = evt.WhatId;
        }
    }
}
