/**
 * @description Tests for InterviewCalendarService
 */
@isTest
private class InterviewCalendarServiceTest {

    // A future weekday 10 AM slot, so EventValidationHandler accepts it
    private static Datetime futureWeekdaySlot() {
        Date day = Date.today().toStartOfWeek().addDays(10);
        return Datetime.newInstance(day, Time.newInstance(10, 0, 0, 0));
    }

    private static Event createEvent(String subject, Id whatId, Datetime startTime) {
        Event evt = new Event(
            Subject = subject,
            WhatId = whatId,
            StartDateTime = startTime,
            EndDateTime = startTime.addHours(1)
        );
        insert evt;
        return evt;
    }

    @isTest
    static void upcomingInterviewsExcludeUnrelatedEvents() {
        Job_Application__c jobApp = TestDataFactory.createJobApplication(true);
        Datetime slot = futureWeekdaySlot();
        createEvent('Chat with hiring manager', jobApp.Id, slot);
        createEvent('Interview prep', null, slot.addHours(2));
        createEvent('Dentist', null, slot.addHours(4));

        List<InterviewCalendarService.InterviewEvent> upcoming = InterviewCalendarService.getUpcomingInterviews();

        System.assertEquals(2, upcoming.size(), 'Only job-related events should be listed');
        System.assertEquals(jobApp.Id, upcoming[0].relatedRecordId, 'Earliest event should come first');
        System.assertEquals(0, InterviewCalendarService.getPastInterviews().size(), 'Nothing has happened yet');
    }

    @isTest
    static void findConflictsDetectsOnlyOverlaps() {
        Datetime slot = futureWeekdaySlot();
        createEvent('Dentist', null, slot);

        System.assertEquals(1, InterviewCalendarService.findConflicts(slot.addMinutes(30), slot.addMinutes(90)).size(),
            'Any overlapping event is a conflict');
        System.assertEquals(0, InterviewCalendarService.findConflicts(slot.addHours(1), slot.addHours(2)).size(),
            'Back-to-back events do not conflict');
    }

    @isTest
    static void findConflictsRejectsInvalidRange() {
        Datetime slot = futureWeekdaySlot();
        try {
            InterviewCalendarService.findConflicts(slot, slot);
            System.assert(false, 'Should reject an empty time range');
        } catch (AuraHandledException e) {
            System.assert(e.getMessage().contains('before the end time'), e.getMessage());
        }
    }
}
