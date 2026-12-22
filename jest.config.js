const { jestConfig } = require('@salesforce/sfdx-lwc-jest/config');

module.exports = {
    ...jestConfig,
    // scripts/documentation-migration is a separate TypeScript package with its own Jest setup
    roots: ['<rootDir>/force-app'],
    moduleNameMapper: {
        ...jestConfig.moduleNameMapper,
        // The Jest resolver does not look for CSS-only modules
        '^c/trackerStyles$': '<rootDir>/force-app/main/default/lwc/trackerStyles/trackerStyles.css'
    }
};
