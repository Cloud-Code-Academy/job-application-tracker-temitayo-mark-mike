const { jestConfig } = require('@salesforce/sfdx-lwc-jest/config');

module.exports = {
    ...jestConfig,
    // scripts/documentation-migration is a separate package with its own Jest setup
    roots: ['<rootDir>/force-app'],
    moduleNameMapper: {
        ...(jestConfig.moduleNameMapper || {}),
        '^lightning/navigation$': '<rootDir>/jest.navigation.js'
    },
    setupFilesAfterEnv: [...(jestConfig.setupFilesAfterEnv || []), '<rootDir>/jest.setup.js'],
    testPathIgnorePatterns: [
        ...(jestConfig.testPathIgnorePatterns || []),
        '/node_modules/',
        // Not deployable yet, see .forceignore
        '/lwc/mobileFeedbackCapture/',
        '/lwc/performanceDashboard/',
        // These tests read private component state, which LWC does not expose; they need rewriting against the DOM
        '/lwc/interviewFeedbackCollector/'
    ]
};
