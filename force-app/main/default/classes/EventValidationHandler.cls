/**
 * @description Handler class for Event validation trigger
 * Manages calendar validation logic including double-booking prevention
 * @author Temitayo Oluwalade
 * @date 2024
 */
public with sharing class EventValidationHandler {
    
    /**
     * @description Handles before insert logic
     * @param newEvents List of new Event records
     */
    public void beforeInsert(List<Event> newEvents) {
        validateEventScheduling(newEvents, null);
    }
    
    /**
     * @description Handles before update logic
     * @param newEvents List of updated Event records
     * @param oldMap Map of old Event records
     */
    public void beforeUpdate(List<Event> newEvents, Map<Id, Event> oldMap) {
        validateEventScheduling(newEvents, oldMap);
    }
    
    /**
     * @description Validates event scheduling rules
     * @param events List of Event records to validate
     * @param oldMap Map of old Event records (null for insert)
     */
    private void validateEventScheduling(List<Event> events, Map<Id, Event> oldMap) {
        List<Event> eventsToValidate = new List<Event>();
        
        // Filter events that need validation
        for (Event evt : events) {
            // Skip events without times, and all-day events, which do not block a time slot
            if (evt.StartDateTime == null || evt.EndDateTime == null || evt.IsAllDayEvent == true) {
                continue;
            }
            
            // Skip validation if this is an update and times haven't changed
            if (oldMap != null) {
                Event oldEvent = oldMap.get(evt.Id);
                if (oldEvent.StartDateTime == evt.StartDateTime && 
                    oldEvent.EndDateTime == evt.EndDateTime &&
                    oldEvent.OwnerId == evt.OwnerId) {
                    continue;
                }
            }
            
            eventsToValidate.add(evt);
        }
        
        if (eventsToValidate.isEmpty()) {
            return;
        }
        
        // Perform validations
        validateWeekendMeetings(eventsToValidate);
        validateDoubleBooking(eventsToValidate);
        validateBusinessHours(eventsToValidate);
        validateEventDuration(eventsToValidate);
    }
    
    /**
     * @description Validates that meetings are not scheduled on weekends
     * @param events List of Event records to validate
     */
    private void validateWeekendMeetings(List<Event> events) {
        for (Event evt : events) {
            if (evt.StartDateTime == null) continue;
            
            // Get day of week (1 = Sunday, 7 = Saturday)
            Date eventDate = evt.StartDateTime.date();
            Datetime eventDateTime = Datetime.newInstance(eventDate.year(), eventDate.month(), eventDate.day());
            String dayOfWeek = eventDateTime.format('EEEE');
            
            if (dayOfWeek == 'Saturday' || dayOfWeek == 'Sunday') {
                evt.addError('🚫 Weekend meetings are not allowed. Please schedule during business days (Monday-Friday).');
            }
        }
    }
    
    /**
     * @description Validates that events don't overlap with existing events or with each other
     * @param events List of Event records to validate
     */
    private void validateDoubleBooking(List<Event> events) {
        Set<Id> ownerIds = new Set<Id>();
        Set<Id> eventIds = new Set<Id>();
        Datetime earliestStart = events[0].StartDateTime;
        Datetime latestEnd = events[0].EndDateTime;
        
        for (Event evt : events) {
            ownerIds.add(evt.OwnerId);
            if (evt.Id != null) {
                eventIds.add(evt.Id);
            }
            if (evt.StartDateTime < earliestStart) {
                earliestStart = evt.StartDateTime;
            }
            if (evt.EndDateTime > latestEnd) {
                latestEnd = evt.EndDateTime;
            }
        }
        
        // Read only the period being booked: a full calendar history can exceed the query row limit
        Map<Id, List<Event>> bookedByOwner = new Map<Id, List<Event>>();
        for (Event existingEvent : [
            SELECT Id, OwnerId, StartDateTime, EndDateTime, Subject
            FROM Event
            WHERE OwnerId IN :ownerIds
            AND Id NOT IN :eventIds
            AND IsAllDayEvent = false
            AND StartDateTime < :latestEnd
            AND EndDateTime > :earliestStart
        ]) {
            addBooking(bookedByOwner, existingEvent);
        }
        
        for (Event newEvent : events) {
            List<Event> booked = bookedByOwner.get(newEvent.OwnerId);
            if (booked != null) {
                for (Event other : booked) {
                    if (eventsOverlap(newEvent, other)) {
                        newEvent.addError(String.format(
                            '⚠️ Time conflict detected! This event overlaps with "{0}" scheduled from {1} to {2}. Please choose a different time.',
                            new List<String>{
                                other.Subject,
                                other.StartDateTime.format('MMM d, yyyy h:mm a'),
                                other.EndDateTime.format('h:mm a')
                            }
                        ));
                        break;
                    }
                }
            }
            // Later events in the same save must not overlap this one either
            addBooking(bookedByOwner, newEvent);
        }
    }
    
    private void addBooking(Map<Id, List<Event>> bookedByOwner, Event evt) {
        if (!bookedByOwner.containsKey(evt.OwnerId)) {
            bookedByOwner.put(evt.OwnerId, new List<Event>());
        }
        bookedByOwner.get(evt.OwnerId).add(evt);
    }
    
    /**
     * @description Validates that events are scheduled during business hours
     * @param events List of Event records to validate
     */
    private void validateBusinessHours(List<Event> events) {
        Time opening = Time.newInstance(8, 0, 0, 0);
        Time closing = Time.newInstance(18, 0, 0, 0);
        
        for (Event evt : events) {
            // Compare times, not hours: an 18:30 finish has hour 18 but is after closing
            if (evt.StartDateTime.time() < opening ||
                evt.EndDateTime.time() > closing ||
                evt.StartDateTime.date() != evt.EndDateTime.date()) {
                evt.addError('🕐 Events should be scheduled during business hours (8:00 AM - 6:00 PM). For after-hours meetings, please get manager approval.');
            }
        }
    }
    
    /**
     * @description Validates event duration constraints
     * @param events List of Event records to validate
     */
    private void validateEventDuration(List<Event> events) {
        for (Event evt : events) {
            if (evt.StartDateTime == null || evt.EndDateTime == null) continue;
            
            // Calculate duration in minutes
            Long durationMinutes = (evt.EndDateTime.getTime() - evt.StartDateTime.getTime()) / (1000 * 60);
            
            // Validate minimum duration (15 minutes)
            if (durationMinutes < 15) {
                evt.addError('⏱️ Events must be at least 15 minutes long.');
            }
            
            // Validate maximum duration (8 hours)
            if (durationMinutes > 480) {
                evt.addError('⏱️ Events cannot be longer than 8 hours. For longer events, please create multiple sessions.');
            }
            
            // Validate end time is after start time
            if (evt.EndDateTime <= evt.StartDateTime) {
                evt.addError('⏰ Event end time must be after start time.');
            }
        }
    }
    
    /**
     * @description Checks if two events overlap in time
     * @param event1 First event
     * @param event2 Second event
     * @return True if events overlap, false otherwise
     */
    private Boolean eventsOverlap(Event event1, Event event2) {
        // Events overlap if:
        // event1 starts before event2 ends AND event1 ends after event2 starts
        return (event1.StartDateTime < event2.EndDateTime && 
                event1.EndDateTime > event2.StartDateTime);
    }
}
