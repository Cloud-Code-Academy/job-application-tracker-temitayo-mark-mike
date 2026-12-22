import { createElement } from 'lwc';
import MobileFeedbackCapture from 'c/mobileFeedbackCapture';
import createInterviewFeedback from '@salesforce/apex/InterviewFeedbackService.createInterviewFeedback';

jest.mock('@salesforce/apex/InterviewFeedbackService.createInterviewFeedback', () => ({ default: jest.fn() }), {
    virtual: true
});

const STORAGE_KEY = 'mobileFeedbackOffline';
const flush = async () => {
    for (let i = 0; i < 12; i++) {
        // eslint-disable-next-line no-await-in-loop
        await Promise.resolve();
    }
};
const setOnline = (value) => Object.defineProperty(navigator, 'onLine', { value, configurable: true });

describe('c-mobile-feedback-capture', () => {
    let element;
    const button = (label) =>
        [...element.shadowRoot.querySelectorAll('lightning-button')].find((item) => item.label === label);
    const change = (name, value) =>
        element.shadowRoot
            .querySelector(`[class*="mobile"][name="${name}"], .mobile-radio-group`)
            .dispatchEvent(new CustomEvent('change', { detail: { value } }));
    const mount = () => {
        element = createElement('c-mobile-feedback-capture', { is: MobileFeedbackCapture });
        document.body.appendChild(element);
    };
    const completeForm = async () => {
        element.shadowRoot
            .querySelector('lightning-combobox')
            .dispatchEvent(new CustomEvent('change', { detail: { value: 'a01' } }));
        element.shadowRoot
            .querySelector('lightning-radio-group')
            .dispatchEvent(new CustomEvent('change', { detail: { value: 'Technical Interview' } }));
        await flush();
        for (let step = 0; step < 3; step++) {
            button('Next').click();
            // eslint-disable-next-line no-await-in-loop
            await flush();
        }
    };

    beforeEach(() => {
        localStorage.clear();
        setOnline(true);
    });
    afterEach(() => {
        document.body.removeChild(element);
        jest.clearAllMocks();
        setOnline(true);
    });

    it('keeps Next disabled until an application and type are chosen', async () => {
        mount();
        await flush();
        expect(button('Next').disabled).toBe(true);
        change('jobApplication', 'a01');
        await flush();
        expect(button('Next').disabled).toBe(true);
        element.shadowRoot
            .querySelector('lightning-radio-group')
            .dispatchEvent(new CustomEvent('change', { detail: { value: 'Technical Interview' } }));
        element.shadowRoot
            .querySelector('lightning-combobox')
            .dispatchEvent(new CustomEvent('change', { detail: { value: 'a01' } }));
        await flush();
        expect(button('Next').disabled).toBe(false);
    });

    it('submits feedback and returns to the first step', async () => {
        createInterviewFeedback.mockResolvedValue({ Id: 'a10' });
        mount();
        await completeForm();
        button('Submit Feedback').click();
        await flush();
        const payload = JSON.parse(createInterviewFeedback.mock.calls[0][0].feedbackData);
        expect(payload).toMatchObject({ jobApplicationId: 'a01', interviewType: 'Technical Interview', overallRating: 3 });
        expect(payload.interviewDate).toMatch(/Z$/);
        expect(payload).not.toHaveProperty('attachments');
        expect(button('Next')).toBeDefined();
    });

    it('keeps the form when the server rejects it', async () => {
        createInterviewFeedback.mockRejectedValue({ body: { message: 'Interview type is not valid.' } });
        mount();
        await completeForm();
        button('Submit Feedback').click();
        await flush();
        expect(element.shadowRoot.querySelector('.toast-message').textContent).toBe('Interview type is not valid.');
        expect(button('Submit Feedback')).toBeDefined();
    });

    it('stores feedback while offline and syncs it when back online', async () => {
        setOnline(false);
        createInterviewFeedback.mockResolvedValue({ Id: 'a10' });
        mount();
        await completeForm();
        button('Save Offline').click();
        await flush();
        expect(createInterviewFeedback).not.toHaveBeenCalled();
        expect(JSON.parse(localStorage.getItem(STORAGE_KEY))).toHaveLength(1);

        window.dispatchEvent(new CustomEvent('online'));
        await flush();
        expect(createInterviewFeedback).toHaveBeenCalledTimes(1);
        expect(JSON.parse(localStorage.getItem(STORAGE_KEY))).toHaveLength(0);
    });

    it('does not re-send records that already synced when a later one fails', async () => {
        localStorage.setItem(
            STORAGE_KEY,
            JSON.stringify([
                { id: 1, data: { jobApplicationId: 'a01' } },
                { id: 2, data: { jobApplicationId: 'a02' } }
            ])
        );
        createInterviewFeedback.mockResolvedValueOnce({ Id: 'a10' }).mockRejectedValueOnce(new Error('Timeout'));
        mount();
        window.dispatchEvent(new CustomEvent('online'));
        await flush();
        expect(JSON.parse(localStorage.getItem(STORAGE_KEY)).map((record) => record.id)).toEqual([2]);
    });
});
