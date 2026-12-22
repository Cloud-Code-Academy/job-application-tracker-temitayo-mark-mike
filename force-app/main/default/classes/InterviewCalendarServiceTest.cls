/**
 * @description Tests for InterviewCalendarService
 */
@isTest
private inherited sharing class InterviewCalendarServiceTest {
    
    // Next Monday, so EventValidationHandler's weekend and business-hours rules pass
    private static Datetime nextMondayAt(Integer hour) {
        Date monday = Date.today().addDays(1);
        while (Datetime.newInstance(monday, Time.newInstance(12, 0, 0, 0)).format('EEE') != 'Mon') {
            monday = monday.addDays(1);
        }
        return Datetime.newInstance(monday, Time.newInstance(hour, 0, 0, 0));
    }
    
    @TestSetup
    static void setup() {
        insert new Event(
            Subject = 'Existing interview',
            StartDateTime = nextMondayAt(10),
            EndDateTime = nextMondayAt(11),
            OwnerId = UserInfo.getUserId()
        );
    }
    
    @isTest
    static void findsOverlappingEvents() {
        Test.startTest();
        List<InterviewCalendarService.InterviewEvent> conflicts = InterviewCalendarService.getConflicts(
            nextMondayAt(10).addMinutes(30), nextMondayAt(12)
        );
        Test.stopTest();
        
        System.assertEquals(1, conflicts.size(), 'The overlapping event should be reported');
        System.assertEquals('Existing interview', conflicts[0].subject, 'The real event should be returned');
    }
    
    @isTest
    static void allowsBackToBackEvents() {
        System.assertEquals(0, InterviewCalendarService.getConflicts(nextMondayAt(11), nextMondayAt(12)).size(),
            'An event that starts when another ends is not a conflict');
        System.assertEquals(0, InterviewCalendarService.getConflicts(null, null).size(),
            'Missing times should return no conflicts');
    }
    
    @isTest
    static void listsUpcomingInterviews() {
        System.assertEquals(1, InterviewCalendarService.getUpcomingInterviews().size(), 'Future event should be upcoming');
        System.assertEquals(0, InterviewCalendarService.getPastInterviews().size(), 'Future event should not be past');
    }
}
