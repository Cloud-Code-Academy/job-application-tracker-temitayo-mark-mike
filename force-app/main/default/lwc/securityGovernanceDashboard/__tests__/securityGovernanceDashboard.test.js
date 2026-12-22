import { createElement } from 'lwc';
import SecurityGovernanceDashboard from 'c/securityGovernanceDashboard';
import getSecurityAssessment from '@salesforce/apex/SecurityGovernanceService.getSecurityAssessment';

jest.mock('@salesforce/apex/SecurityGovernanceService.getSecurityAssessment', () => {
    const { createApexTestWireAdapter } = require('@salesforce/sfdx-lwc-jest');
    return { default: createApexTestWireAdapter(jest.fn()) };
}, { virtual: true });

describe('c-security-governance-dashboard', () => {
    let element;
    beforeEach(() => {
        jest.spyOn(console, 'error').mockImplementation(() => {});
        element = createElement('c-security-governance-dashboard', { is: SecurityGovernanceDashboard });
        document.body.appendChild(element);
    });
    afterEach(() => {
        document.body.removeChild(element);
        jest.restoreAllMocks();
    });

    it('labels placeholder figures as sample data', () => {
        expect(element.shadowRoot.querySelector('[role="note"]').textContent).toContain('Sample data');
    });

    it('shows the security score', async () => {
        getSecurityAssessment.emit({ securityScore: 85, complianceScore: 92 });
        await Promise.resolve();
        expect(element.shadowRoot.querySelector('.security-value').textContent).toBe('85');
    });

    it('shows an error when the assessment fails', async () => {
        getSecurityAssessment.error({ message: 'Server error' });
        await Promise.resolve();
        expect(element.shadowRoot.querySelector('[role="alert"]').textContent).toContain(
            'Failed to load security assessment'
        );
    });
});
