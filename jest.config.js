const { jestConfig } = require('@salesforce/sfdx-lwc-jest/config');

module.exports = {
    ...jestConfig,
    // Jest's LWC resolver doesn't find CSS-only modules
    moduleNameMapper: {
        ...jestConfig.moduleNameMapper,
        '^c/theme$': '<rootDir>/force-app/main/default/lwc/theme/theme.css'
    },
    roots: ['<rootDir>/force-app'],
    // Unfinished components, also excluded in .forceignore. See docs/project/KNOWN_GAPS.md
    testPathIgnorePatterns: ['/node_modules/', '/mobileFeedbackCapture/', '/performanceDashboard/']
};
