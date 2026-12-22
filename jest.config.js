const { jestConfig } = require('@salesforce/sfdx-lwc-jest/config');

module.exports = {
    ...jestConfig,
    // scripts/documentation-migration is a separate TypeScript package with its own Jest setup
    roots: ['<rootDir>/force-app'],
    moduleNameMapper: {
        ...jestConfig.moduleNameMapper,
        // CSS-only module, which the LWC resolver doesn't look up on its own
        '^c/trackerStyles$': '<rootDir>/force-app/main/default/lwc/trackerStyles/trackerStyles.css'
    },
    setupFiles: [...(jestConfig.setupFiles || []), '<rootDir>/jest.setup.js']
};
