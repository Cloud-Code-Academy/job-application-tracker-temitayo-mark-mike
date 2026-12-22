/**
 * @description Test class for Event validation handler
 * @author Temitayo Oluwalade
 * @date 2024
 */
@isTest
public inherited sharing class EventValidationHandlerTest {
    
    /**
     * @description Test data setup method
     */
    @TestSetup
    static void setupTestData() {
        // Create test user for event ownership
        User testUser = [SELECT Id FROM User WHERE Id = :UserInfo.getUserId()];
        
        // Create test job application
        Job_Application__c testJob = new Job_Application__c(
            Company_Name__c = 'Test Company',
            Position_Title__c = 'Software Developer',
            Status__c = 'Interviewing'
        );
        insert testJob;
    }
    
    /**
     * @description Test weekend meeting validation
     */
    @isTest
    static void testWeekendMeetingValidation() {
        // Get next Saturday
        Date today = Date.today();
        Date nextSaturday = today.addDays((7 - Math.mod(today.toStartOfWeek().daysBetween(today), 7) + 6));
        
        Event weekendEvent = new Event(
            Subject = 'Weekend Interview',
            StartDateTime = Datetime.newInstance(nextSaturday, Time.newInstance(10, 0, 0, 0)),
            EndDateTime = Datetime.newInstance(nextSaturday, Time.newInstance(11, 0, 0, 0))
        );
        
        Test.startTest();
        try {
            insert weekendEvent;
            System.assert(false, 'Should have failed due to weekend validation');
        } catch (DmlException e) {
            System.assert(e.getMessage().contains('Weekend meetings are not allowed'), 
                         'Should contain weekend validation message');
        }
        Test.stopTest();
    }
    
    /**
     * @description Test business hours validation
     */
    @isTest
    static void testBusinessHoursValidation() {
        Date tomorrow = getNextBusinessDay();
        
        // Test early morning event (before 8 AM)
        Event earlyEvent = new Event(
            Subject = 'Early Morning Interview',
            StartDateTime = Datetime.newInstance(tomorrow, Time.newInstance(7, 0, 0, 0)),
            EndDateTime = Datetime.newInstance(tomorrow, Time.newInstance(8, 0, 0, 0))
        );
        
        Test.startTest();
        try {
            insert earlyEvent;
            System.assert(false, 'Should have failed due to business hours validation');
        } catch (DmlException e) {
            System.assert(e.getMessage().contains('business hours'), 
                         'Should contain business hours validation message');
        }
        Test.stopTest();
    }
    
    /**
     * @description Test event duration validation
     */
    @isTest
    static void testEventDurationValidation() {
        Date tomorrow = getNextBusinessDay();
        
        // Test very short event (less than 15 minutes)
        Event shortEvent = new Event(
            Subject = 'Short Interview',
            StartDateTime = Datetime.newInstance(tomorrow, Time.newInstance(10, 0, 0, 0)),
            EndDateTime = Datetime.newInstance(tomorrow, Time.newInstance(10, 10, 0, 0))
        );
        
        Test.startTest();
        try {
            insert shortEvent;
            System.assert(false, 'Should have failed due to duration validation');
        } catch (DmlException e) {
            System.assert(e.getMessage().contains('15 minutes'), 
                         'Should contain minimum duration validation message');
        }
        Test.stopTest();
    }
    
    /**
     * @description Test double booking validation
     */
    @isTest
    static void testDoubleBookingValidation() {
        Date nextBusinessDay = getNextBusinessDay();
        Datetime startTime = Datetime.newInstance(nextBusinessDay, Time.newInstance(10, 0, 0, 0));
        Datetime endTime = Datetime.newInstance(nextBusinessDay, Time.newInstance(11, 0, 0, 0));
        
        // Create first event
        Event firstEvent = new Event(
            Subject = 'First Interview',
            StartDateTime = startTime,
            EndDateTime = endTime
        );
        insert firstEvent;
        
        // Try to create overlapping event
        Event overlappingEvent = new Event(
            Subject = 'Overlapping Interview',
            StartDateTime = startTime.addMinutes(30),
            EndDateTime = endTime.addMinutes(30)
        );
        
        Test.startTest();
        try {
            insert overlappingEvent;
            System.assert(false, 'Should have failed due to double booking validation');
        } catch (DmlException e) {
            System.assert(e.getMessage().contains('Time conflict'), 
                         'Should contain time conflict validation message');
        }
        Test.stopTest();
    }
    
    /**
     * @description Test valid event creation
     */
    @isTest
    static void testValidEventCreation() {
        Date tomorrow = getNextBusinessDay();
        
        Event validEvent = new Event(
            Subject = 'Valid Interview',
            StartDateTime = Datetime.newInstance(tomorrow, Time.newInstance(10, 0, 0, 0)),
            EndDateTime = Datetime.newInstance(tomorrow, Time.newInstance(11, 0, 0, 0))
        );
        
        Test.startTest();
        insert validEvent;
        Test.stopTest();
        
        // Verify event was created successfully
        Event insertedEvent = [SELECT Id, Subject FROM Event WHERE Id = :validEvent.Id];
        System.assertEquals('Valid Interview', insertedEvent.Subject, 'Event should be created successfully');
    }
    
    /**
     * @description Test event update validation
     */
    @isTest
    static void testEventUpdateValidation() {
        Date tomorrow = getNextBusinessDay();
        
        // Create valid event
        Event validEvent = new Event(
            Subject = 'Valid Interview',
            StartDateTime = Datetime.newInstance(tomorrow, Time.newInstance(10, 0, 0, 0)),
            EndDateTime = Datetime.newInstance(tomorrow, Time.newInstance(11, 0, 0, 0))
        );
        insert validEvent;
        
        // Try to update to weekend
        Date nextSaturday = tomorrow.addDays((7 - Math.mod(tomorrow.toStartOfWeek().daysBetween(tomorrow), 7) + 6));
        validEvent.StartDateTime = Datetime.newInstance(nextSaturday, Time.newInstance(10, 0, 0, 0));
        validEvent.EndDateTime = Datetime.newInstance(nextSaturday, Time.newInstance(11, 0, 0, 0));
        
        Test.startTest();
        try {
            update validEvent;
            System.assert(false, 'Should have failed due to weekend validation');
        } catch (DmlException e) {
            System.assert(e.getMessage().contains('Weekend meetings'), 
                         'Should contain weekend validation message');
        }
        Test.stopTest();
    }
    
    /**
     * @description Test bulk event processing
     */
    @isTest
    static void testBulkEventProcessing() {
        List<Event> events = new List<Event>();
        Date tomorrow = getNextBusinessDay();
        
        // Create multiple valid events (skip weekends)
        Integer daysAdded = 0;
        for (Integer i = 0; i < 20; i++) { // Reduced to 20 to avoid too many weekend skips
            Date eventDate = tomorrow.addDays(daysAdded);

            // Skip weekends - check day of week (1=Sunday, 7=Saturday)
            Datetime eventDateTime = Datetime.newInstance(eventDate.year(), eventDate.month(), eventDate.day());
            String dayOfWeek = eventDateTime.format('EEEE');

            while (dayOfWeek == 'Saturday' || dayOfWeek == 'Sunday') {
                daysAdded++;
                eventDate = tomorrow.addDays(daysAdded);
                eventDateTime = Datetime.newInstance(eventDate.year(), eventDate.month(), eventDate.day());
                dayOfWeek = eventDateTime.format('EEEE');
            }

            Integer hourOffset = Math.mod(i, 8);
            events.add(new Event(
                Subject = 'Bulk Interview ' + i,
                StartDateTime = Datetime.newInstance(eventDate, Time.newInstance(10 + hourOffset, 0, 0, 0)), // Vary hours to avoid conflicts
                EndDateTime = Datetime.newInstance(eventDate, Time.newInstance(11 + hourOffset, 0, 0, 0))
            ));

            daysAdded++;
        }
        
        Test.startTest();
        insert events;
        Test.stopTest();
        
        // Verify all events were created
        List<Event> insertedEvents = [SELECT Id FROM Event WHERE Id IN :events];
        System.assertEquals(20, insertedEvents.size(), 'All bulk events should be created');
    }
    
    /**
     * @description Test events overlap utility method
     */
    @isTest
    static void testEventsOverlapLogic() {
        Date tomorrow = getNextBusinessDay();
        
        Event event1 = new Event(
            Subject = 'Event 1',
            StartDateTime = Datetime.newInstance(tomorrow, Time.newInstance(10, 0, 0, 0)),
            EndDateTime = Datetime.newInstance(tomorrow, Time.newInstance(11, 0, 0, 0))
        );
        
        Event event2 = new Event(
            Subject = 'Event 2',
            StartDateTime = Datetime.newInstance(tomorrow, Time.newInstance(10, 30, 0, 0)),
            EndDateTime = Datetime.newInstance(tomorrow, Time.newInstance(11, 30, 0, 0))
        );
        
        Event event3 = new Event(
            Subject = 'Event 3',
            StartDateTime = Datetime.newInstance(tomorrow, Time.newInstance(12, 0, 0, 0)),
            EndDateTime = Datetime.newInstance(tomorrow, Time.newInstance(13, 0, 0, 0))
        );
        
        // Test through trigger (indirect test of overlap logic)
        insert event1;
        
        Test.startTest();
        
        // This should fail due to overlap
        try {
            insert event2;
            System.assert(false, 'Should have failed due to overlap');
        } catch (DmlException e) {
            System.assert(e.getMessage().contains('Time conflict'), 'Should detect overlap');
        }
        
        // This should succeed (no overlap)
        insert event3;
        
        Test.stopTest();
        
        // Verify non-overlapping event was created
        Event insertedEvent3 = [SELECT Id, Subject FROM Event WHERE Id = :event3.Id];
        System.assertEquals('Event 3', insertedEvent3.Subject, 'Non-overlapping event should be created');
    }
    
    /**
     * @description Test edge case: events with null datetime fields
     */
    @isTest
    static void testNullDateTimeFields() {
        Event eventWithNullFields = new Event(
            Subject = 'Event with null fields',
            ActivityDateTime = Datetime.now().addDays(1),  // Required field for Event
            DurationInMinutes = 60
            // StartDateTime and EndDateTime are null - should not trigger our custom validation
        );

        Test.startTest();
        // Should not trigger validation errors for null datetime fields
        insert eventWithNullFields;
        Test.stopTest();

        // Verify event was created (validation should be skipped for null fields)
        Event insertedEvent = [SELECT Id, Subject FROM Event WHERE Id = :eventWithNullFields.Id];
        System.assertEquals('Event with null fields', insertedEvent.Subject, 'Event with null fields should be created');
    }
    
    /**
     * @description Helper method to get the next business day (Monday-Friday)
     * @return Date Next business day
     */
    private static Date getNextBusinessDay() {
        Date testDate = Date.today().addDays(1);
        
        // Keep adding days until we get a weekday
        while (true) {
            Datetime testDateTime = Datetime.newInstance(testDate, Time.newInstance(0, 0, 0, 0));
            String dayOfWeek = testDateTime.format('u'); // ISO day of week (1=Monday, 7=Sunday)
            Integer dayNum = Integer.valueOf(dayOfWeek);
            
            // If it's Monday through Friday (1-5), we're good
            if (dayNum >= 1 && dayNum <= 5) {
                break;
            }
            
            // Otherwise, move to next day
            testDate = testDate.addDays(1);
        }
        
        return testDate;
    }
    
    /**
     * @description Two overlapping events saved together should not both succeed
     */
    @isTest
    static void testOverlapWithinSameSave() {
        Date weekday = getNextWeekday();
        List<Event> events = new List<Event>{
            createEvent('First', weekday, 10, 0, 11, 0),
            createEvent('Second', weekday, 10, 30, 11, 30),
            createEvent('Third', weekday, 13, 0, 14, 0)
        };
        
        Test.startTest();
        List<Database.SaveResult> results = Database.insert(events, false);
        Test.stopTest();
        
        System.assert(results[0].isSuccess(), 'The first event should be saved');
        System.assert(!results[1].isSuccess(), 'The overlapping event should be rejected');
        System.assert(results[2].isSuccess(), 'The separate event should be saved');
    }
    
    /**
     * @description Business hours end at 6:00 PM exactly
     */
    @isTest
    static void testClosingTimeBoundary() {
        Date weekday = getNextWeekday();
        
        Test.startTest();
        Database.SaveResult endsAtSix = Database.insert(createEvent('On time', weekday, 17, 0, 18, 0), false);
        Database.SaveResult endsHalfPast = Database.insert(createEvent('Late', weekday, 18, 0, 18, 30), false);
        Test.stopTest();
        
        System.assert(endsAtSix.isSuccess(), 'An event ending at 6:00 PM is within business hours');
        System.assert(!endsHalfPast.isSuccess(), 'An event ending at 6:30 PM is after hours');
    }
    
    /**
     * @description The scheduler component asks for real conflicts before saving
     */
    @isTest
    static void testGetConflicts() {
        Date weekday = getNextWeekday();
        insert createEvent('Booked', weekday, 10, 0, 11, 0);
        
        Test.startTest();
        List<InterviewCalendarService.InterviewEvent> conflicts = InterviewCalendarService.getConflicts(
            Datetime.newInstance(weekday, Time.newInstance(10, 30, 0, 0)),
            Datetime.newInstance(weekday, Time.newInstance(11, 30, 0, 0))
        );
        List<InterviewCalendarService.InterviewEvent> afterwards = InterviewCalendarService.getConflicts(
            Datetime.newInstance(weekday, Time.newInstance(11, 0, 0, 0)),
            Datetime.newInstance(weekday, Time.newInstance(12, 0, 0, 0))
        );
        Test.stopTest();
        
        System.assertEquals(1, conflicts.size(), 'The overlapping event should be returned');
        System.assertEquals('Booked', conflicts[0].subject, 'The conflict should identify the event');
        System.assertEquals(0, afterwards.size(), 'Back-to-back events do not conflict');
    }
    
    private static Event createEvent(String subject, Date day, Integer startHour, Integer startMinute, Integer endHour, Integer endMinute) {
        return new Event(
            Subject = subject,
            StartDateTime = Datetime.newInstance(day, Time.newInstance(startHour, startMinute, 0, 0)),
            EndDateTime = Datetime.newInstance(day, Time.newInstance(endHour, endMinute, 0, 0))
        );
    }
    
    /**
     * @description First weekday after today, so results do not depend on the day the tests run
     */
    private static Date getNextWeekday() {
        Date day = Date.today().addDays(1);
        while (Math.mod(Date.newInstance(1900, 1, 1).daysBetween(day), 7) >= 5) { // 1900-01-01 was a Monday
            day = day.addDays(1);
        }
        return day;
    }
}
