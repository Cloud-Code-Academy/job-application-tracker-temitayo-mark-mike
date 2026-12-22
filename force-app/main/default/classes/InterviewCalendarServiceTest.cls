/**
 * @description Tests for InterviewCalendarService
 */
@isTest
private inherited sharing class InterviewCalendarServiceTest {

    // Next Monday, 10:00 - satisfies the weekend and business-hours rules on Event
    private static Datetime nextMondayAt(Integer hour) {
        Date monday = Date.newInstance(1900, 1, 1);
        Integer sinceMonday = Math.mod(monday.daysBetween(Date.today()), 7);
        return Datetime.newInstance(Date.today().addDays(7 - sinceMonday), Time.newInstance(hour, 0, 0, 0));
    }

    private static Event newEvent(String subject, Id whatId, Integer hour) {
        return new Event(
            Subject = subject,
            WhatId = whatId,
            StartDateTime = nextMondayAt(hour),
            EndDateTime = nextMondayAt(hour + 1)
        );
    }

    @isTest
    static void listsOnlyInterviewEvents() {
        Job_Application__c app = TestDataFactory.createJobApplication(true);
        insert new List<Event>{ newEvent('Phone screen', app.Id, 10), newEvent('Dentist', null, 14) };

        Test.startTest();
        List<InterviewCalendarService.InterviewEvent> upcoming = InterviewCalendarService.getUpcomingInterviews();
        Test.stopTest();

        System.assertEquals(1, upcoming.size(), 'Unrelated events should be left out');
        System.assertEquals('Phone screen', upcoming[0].subject);
        System.assertEquals(app.Id, upcoming[0].relatedRecordId);
        System.assertEquals(0, InterviewCalendarService.getPastInterviews().size());
    }

    @isTest
    static void findsOverlapsButNotAdjacentEvents() {
        insert newEvent('Dentist', null, 14);

        System.assertEquals(1, InterviewCalendarService.findConflicts(
            nextMondayAt(14).addMinutes(30), nextMondayAt(16)).size(), 'Overlapping event is a conflict');
        System.assertEquals(0, InterviewCalendarService.findConflicts(
            nextMondayAt(15), nextMondayAt(16)).size(), 'Back-to-back events do not conflict');
    }

    @isTest
    static void rejectsInvalidRange() {
        try {
            InterviewCalendarService.findConflicts(nextMondayAt(15), nextMondayAt(14));
            System.assert(false, 'Expected an exception');
        } catch (AuraHandledException e) {
            System.assertNotEquals(null, e);
        }
    }

    @isTest
    static void openApplicationsExcludeClosed() {
        TestDataFactory.createJobApplications(2, 'Applied', true);
        TestDataFactory.createJobApplications(1, 'Closed', true);
        System.assertEquals(2, InterviewCalendarService.getOpenApplications().size());
    }
}
