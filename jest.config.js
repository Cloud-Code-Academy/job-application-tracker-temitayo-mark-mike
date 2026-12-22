const { jestConfig } = require('@salesforce/sfdx-lwc-jest/config');

module.exports = {
    ...jestConfig,
    // scripts/documentation-migration is a separate TypeScript project with its own Jest setup
    roots: ['<rootDir>/force-app']
};
