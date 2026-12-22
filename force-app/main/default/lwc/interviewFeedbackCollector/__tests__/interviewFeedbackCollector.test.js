import { createElement } from 'lwc';
import InterviewFeedbackCollector from 'c/interviewFeedbackCollector';
import createFeedback from '@salesforce/apex/InterviewFeedbackService.createFeedback';

jest.mock('@salesforce/apex/InterviewFeedbackService.createFeedback', () => ({ default: jest.fn() }), { virtual: true });

const OFFLINE_KEY = 'interviewFeedbackOffline';
const flush = async () => {
    for (let i = 0; i < 8; i++) {
        // eslint-disable-next-line no-await-in-loop
        await Promise.resolve();
    }
};
const setOnline = (value) => Object.defineProperty(navigator, 'onLine', { value, configurable: true });

describe('c-interview-feedback-collector', () => {
    let element;
    const button = (label) =>
        [...element.shadowRoot.querySelectorAll('lightning-button')].find((item) => item.label === label);
    const fill = (fieldName, value) => {
        const field = [...element.shadowRoot.querySelectorAll('lightning-input-field')].find(
            (item) => item.fieldName === fieldName
        );
        field.value = value;
        field.dispatchEvent(new CustomEvent('change', { detail: { value } }));
    };
    const mount = () => {
        element = createElement('c-interview-feedback-collector', { is: InterviewFeedbackCollector });
        document.body.appendChild(element);
    };
    const completeAndSave = async () => {
        fill('Job_Application__c', ['a01']);
        fill('Interview_Round__c', 'Round 1');
        fill('Interview_Type__c', 'Technical Interview');
        await flush();
        for (let step = 0; step < 3; step++) {
            button('Next').click();
            // eslint-disable-next-line no-await-in-loop
            await flush();
        }
        element.shadowRoot
            .querySelector('lightning-record-edit-form')
            .dispatchEvent(new CustomEvent('submit', { cancelable: true }));
        await flush();
    };

    beforeEach(() => {
        jest.useFakeTimers();
        localStorage.clear();
        setOnline(true);
    });
    afterEach(() => {
        document.body.removeChild(element);
        jest.useRealTimers();
        jest.clearAllMocks();
        setOnline(true);
    });

    it('requires an application, round and type', async () => {
        mount();
        await flush();
        expect(button('Next').disabled).toBe(true);
        fill('Job_Application__c', ['a01']);
        fill('Interview_Round__c', 'Round 1');
        fill('Interview_Type__c', 'Technical Interview');
        await flush();
        expect(button('Next').disabled).toBe(false);
    });

    it('saves the chosen application and answers', async () => {
        createFeedback.mockResolvedValue([{}]);
        mount();
        await flush();
        await completeAndSave();
        const [record] = createFeedback.mock.calls[0][0].feedbackRecords;
        expect(record).toMatchObject({
            Job_Application__c: 'a01',
            Interview_Round__c: 'Round 1',
            Interview_Type__c: 'Technical Interview'
        });
        expect(element.shadowRoot.querySelector('.slds-alert_success')).not.toBeNull();
    });

    it('shows the server message when saving fails', async () => {
        createFeedback.mockRejectedValue({ body: { message: 'Rating is out of range.' } });
        mount();
        await flush();
        await completeAndSave();
        expect(element.shadowRoot.querySelector('.slds-alert_error').textContent).toContain('Rating is out of range.');
    });

    it('stores only record fields offline, then syncs them', async () => {
        setOnline(false);
        createFeedback.mockResolvedValue([{}]);
        mount();
        await flush();
        await completeAndSave();
        const [stored] = JSON.parse(localStorage.getItem(OFFLINE_KEY));
        // Apex rejects unknown fields when it deserializes the record
        expect(Object.keys(stored).every((key) => key.endsWith('__c'))).toBe(true);

        window.dispatchEvent(new CustomEvent('online'));
        await flush();
        expect(createFeedback).toHaveBeenCalledTimes(1);
        expect(JSON.parse(localStorage.getItem(OFFLINE_KEY))).toHaveLength(0);
    });
});
