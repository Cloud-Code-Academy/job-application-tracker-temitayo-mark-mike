#!/usr/bin/env node
/**
 * Compiles every LWC with Salesforce's compiler and checks that each Apex method, custom field and
 * child component it uses exists in this project. Catches errors that otherwise only show up on deploy.
 *
 * Usage: npm run validate:lwc
 */
const fs = require('fs');
const path = require('path');
const { transformSync } = require('@lwc/compiler');

const SOURCE = path.resolve(__dirname, '../force-app/main/default');
const LWC = path.join(SOURCE, 'lwc');
// Unfinished components, also excluded in .forceignore. See docs/project/KNOWN_GAPS.md
const SKIP = new Set(['mobileFeedbackCapture', 'performanceDashboard']);

const problems = [];

function hasAuraMethod(className, method) {
    const file = path.join(SOURCE, 'classes', `${className}.cls`);
    if (!fs.existsSync(file)) return false;
    return new RegExp(`@AuraEnabled[^;{]*?\\s${method}\\s*\\(`, 'i').test(fs.readFileSync(file, 'utf8'));
}

function checkReferences(name, file, source) {
    for (const [, className, method] of source.matchAll(/@salesforce\/apex\/(\w+)\.(\w+)/g)) {
        if (!hasAuraMethod(className, method)) problems.push(`${name}: no @AuraEnabled ${className}.${method}`);
    }
    for (const [, object, field] of source.matchAll(/@salesforce\/schema\/(\w+)\.(\w+__c)/g)) {
        if (!fs.existsSync(path.join(SOURCE, 'objects', object, 'fields', `${field}.field-meta.xml`))) {
            problems.push(`${name}: no field ${object}.${field}`);
        }
    }
    if (file.endsWith('.html')) {
        for (const [, tag] of source.matchAll(/<c-([\w-]+)/g)) {
            const child = tag.replace(/-(\w)/g, (_, letter) => letter.toUpperCase());
            if (!fs.existsSync(path.join(LWC, child))) problems.push(`${name}: no component c-${tag}`);
        }
    }
}

const components = fs
    .readdirSync(LWC, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !SKIP.has(entry.name))
    .map((entry) => entry.name);

for (const name of components) {
    for (const file of fs.readdirSync(path.join(LWC, name)).filter((item) => /\.(js|html|css)$/.test(item))) {
        const source = fs.readFileSync(path.join(LWC, name, file), 'utf8');
        try {
            transformSync(source, file, { name, namespace: 'c' });
        } catch (error) {
            problems.push(`${name}/${file}: ${error.message.split('\n')[0]}`);
        }
        checkReferences(name, file, source);
    }
}

if (problems.length) {
    console.error(problems.join('\n'));
    process.exit(1);
}
console.log(`${components.length} components are valid`);
