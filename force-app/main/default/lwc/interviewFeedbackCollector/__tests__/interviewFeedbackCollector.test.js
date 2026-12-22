import { createElement } from 'lwc';
import InterviewFeedbackCollector from 'c/interviewFeedbackCollector';
import createFeedback from '@salesforce/apex/InterviewFeedbackService.createFeedback';
import getFeedbackTemplate from '@salesforce/apex/FeedbackTemplateService.getFeedbackTemplate';

jest.mock('@salesforce/apex/InterviewFeedbackService.createFeedback', () => ({ default: jest.fn() }), {
    virtual: true
});
jest.mock('@salesforce/apex/FeedbackTemplateService.getFeedbackTemplate', () => ({ default: jest.fn() }), {
    virtual: true
});

const OFFLINE_KEY = 'interviewFeedbackOffline';
const flush = () => new Promise((resolve) => setTimeout(resolve));

async function create(props = {}) {
    const element = createElement('c-interview-feedback-collector', { is: InterviewFeedbackCollector });
    Object.assign(element, { jobApplicationId: 'a00000000000001', ...props });
    document.body.appendChild(element);
    await flush();
    return element;
}

const field = (element, name) =>
    [...element.shadowRoot.querySelectorAll('lightning-input-field')].find((item) => item.fieldName === name);
const button = (element, label) =>
    [...element.shadowRoot.querySelectorAll('lightning-button')].find((item) => item.label === label);

async function fill(element, name, value) {
    const input = field(element, name);
    input.value = value;
    input.dispatchEvent(new CustomEvent('change', { detail: { value } }));
    await flush();
}

async function submit(element) {
    element.shadowRoot
        .querySelector('lightning-record-edit-form')
        .dispatchEvent(new CustomEvent('submit', { cancelable: true }));
    await flush();
}

describe('c-interview-feedback-collector', () => {
    beforeEach(() => {
        localStorage.clear();
        createFeedback.mockResolvedValue([]);
        jest.spyOn(console, 'error').mockImplementation(() => {});
    });

    afterEach(() => {
        document.body.replaceChildren();
        jest.restoreAllMocks();
        jest.clearAllMocks();
    });

    it('only moves on once the required fields are filled', async () => {
        const element = await create();
        expect(button(element, 'Next').disabled).toBeTruthy();
        await fill(element, 'Interview_Round__c', 'Round 1');
        await fill(element, 'Interview_Type__c', 'Technical Interview');
        expect(button(element, 'Next').disabled).toBeFalsy();
        button(element, 'Next').click();
        await flush();
        expect(field(element, 'Interview_Round__c')).toBeUndefined();
        expect(button(element, 'Previous')).toBeDefined();
    });

    it('applies the interview type from a template', async () => {
        getFeedbackTemplate.mockResolvedValue({ Interview_Type__c: 'Case Study' });
        const element = await create({ templateId: 'a01000000000001' });
        expect(field(element, 'Interview_Type__c').value).toBe('Case Study');
    });

    it('saves the feedback, including a changed job application', async () => {
        const element = await create();
        await fill(element, 'Job_Application__c', 'a00000000000002');
        await fill(element, 'Interview_Round__c', 'Round 1');
        await submit(element);
        const [record] = createFeedback.mock.calls[0][0].feedbackRecords;
        expect(record).toMatchObject({ Job_Application__c: 'a00000000000002', Interview_Round__c: 'Round 1' });
    });

    it('shows why saving failed', async () => {
        createFeedback.mockRejectedValue({ body: { message: 'Interview Round is required' } });
        const element = await create();
        await submit(element);
        expect(element.shadowRoot.querySelector('.slds-alert_error').textContent).toContain(
            'Interview Round is required'
        );
    });

    it('resends only unsaved offline feedback after a partial failure', async () => {
        localStorage.setItem(
            OFFLINE_KEY,
            JSON.stringify([
                { Interview_Round__c: 'First', timestamp: '2026-01-01' },
                { Interview_Round__c: 'Second', timestamp: '2026-01-02' }
            ])
        );
        createFeedback.mockResolvedValueOnce([]).mockRejectedValueOnce(new Error('Network'));
        await create();
        window.dispatchEvent(new CustomEvent('online'));
        await flush();
        expect(createFeedback.mock.calls[0][0].feedbackRecords[0]).toEqual({ Interview_Round__c: 'First' });
        const waiting = JSON.parse(localStorage.getItem(OFFLINE_KEY));
        expect(waiting.map((item) => item.Interview_Round__c)).toEqual(['Second']);
    });
});
