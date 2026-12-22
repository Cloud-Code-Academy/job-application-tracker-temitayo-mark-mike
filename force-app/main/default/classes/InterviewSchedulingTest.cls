/**
 * @description Tests for InterviewCalendarService
 */
@IsTest
private inherited sharing class InterviewSchedulingTest {

    // A weekday at 10:00, so EventValidationHandler accepts it
    private static Datetime nextSlot() {
        Date day = Date.today().addDays(1);
        while (Math.mod(Date.newInstance(1900, 1, 1).daysBetween(day), 7) > 4) {
            day = day.addDays(1);
        }
        return Datetime.newInstance(day, Time.newInstance(10, 0, 0, 0));
    }

    private static Event newEvent(String subject, Id whatId, Datetime startTime) {
        return new Event(
            Subject = subject, WhatId = whatId,
            StartDateTime = startTime, EndDateTime = startTime.addHours(1)
        );
    }

    @IsTest
    static void upcomingExcludesUnrelatedEvents() {
        Job_Application__c app = TestDataFactory.createJobApplication(true);
        Datetime slot = nextSlot();
        insert new List<Event>{
            newEvent('Panel with the team', app.Id, slot),
            newEvent('Dentist', null, slot.addHours(2))
        };

        Test.startTest();
        List<InterviewCalendarService.InterviewEvent> upcoming = InterviewCalendarService.getUpcomingInterviews();
        List<InterviewCalendarService.InterviewEvent> past = InterviewCalendarService.getPastInterviews();
        Test.stopTest();

        System.assertEquals(1, upcoming.size(), 'Only the interview should be listed');
        System.assertEquals('Panel with the team', upcoming[0].subject);
        System.assertEquals(0, past.size());
    }

    @IsTest
    static void conflictsCoverAllOverlappingEvents() {
        Datetime slot = nextSlot();
        insert newEvent('Dentist', null, slot);

        Test.startTest();
        System.assertEquals(1, InterviewCalendarService.getConflicts(slot.addMinutes(30), slot.addMinutes(90)).size(),
            'Any overlapping event blocks the slot');
        System.assertEquals(0, InterviewCalendarService.getConflicts(slot.addHours(1), slot.addHours(2)).size(),
            'Back-to-back events do not conflict');
        System.assertEquals(0, InterviewCalendarService.getConflicts(slot, slot).size(),
            'An empty range has no conflicts');
        Test.stopTest();
    }

    @IsTest
    static void openApplicationsExcludeClosed() {
        insert new List<Job_Application__c>{
            TestDataFactory.createJobApplication('Open Co', null, 'Applied', null, false),
            TestDataFactory.createJobApplication('Closed Co', null, 'Closed', null, false)
        };

        List<Job_Application__c> open = InterviewCalendarService.getOpenApplications();
        System.assertEquals(1, open.size());
        System.assertEquals('Open Co', open[0].Company_Name__c);
    }
}
