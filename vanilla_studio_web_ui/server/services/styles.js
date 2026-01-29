// services/styles.js
// CSS File Persistence Service

const fs = require('fs');
const path = require('path');
const config = require('../config');

/**
 * Patch CSS file by adding/updating rules for a selector
 * @param {string} projectName - Project folder name
 * @param {string} filePath - Relative path to CSS file (e.g., 'styles.css')
 * @param {string} selector - CSS selector (e.g., '.button', '#header')
 * @param {object} properties - Object of CSS properties { 'background-color': '#333' }
 */
function patchCSS(projectName, filePath, selector, properties) {
    // Build full path
    const fullPath = path.join(config.PROJECTS_ROOT, projectName, filePath);

    // Security check
    if (!fullPath.startsWith(config.PROJECTS_ROOT)) {
        throw new Error('Access denied: path outside projects root');
    }

    // Read existing CSS or start empty
    let css = '';
    if (fs.existsSync(fullPath)) {
        css = fs.readFileSync(fullPath, 'utf-8');
    }

    // Build new properties string
    const propsString = Object.entries(properties)
        .map(([prop, value]) => `    ${prop}: ${value};`)
        .join('\n');

    // Check if selector already exists
    const selectorRegex = new RegExp(
        `(${escapeRegex(selector)}\\s*\\{[^}]*\\})`,
        'g'
    );

    if (selectorRegex.test(css)) {
        // Update existing rule
        css = css.replace(selectorRegex, (match) => {
            // Parse existing properties
            const existingProps = parseRuleProperties(match);

            // Merge new properties (overwrite existing)
            const mergedProps = { ...existingProps, ...properties };

            // Rebuild rule
            const newPropsString = Object.entries(mergedProps)
                .map(([prop, value]) => `    ${prop}: ${value};`)
                .join('\n');

            return `${selector} {\n${newPropsString}\n}`;
        });
    } else {
        // Append new rule
        const newRule = `\n${selector} {\n${propsString}\n}\n`;
        css += newRule;
    }

    // Ensure directory exists
    const dir = path.dirname(fullPath);
    if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
    }

    // Write file
    fs.writeFileSync(fullPath, css, 'utf-8');

    return {
        file: filePath,
        selector,
        properties,
        action: 'patched'
    };
}

/**
 * Parse properties from a CSS rule block
 */
function parseRuleProperties(ruleBlock) {
    const props = {};
    const propsMatch = ruleBlock.match(/\{([^}]*)\}/);
    if (propsMatch) {
        const propsString = propsMatch[1];
        const lines = propsString.split(';');
        for (const line of lines) {
            const trimmed = line.trim();
            if (trimmed) {
                const colonIndex = trimmed.indexOf(':');
                if (colonIndex > 0) {
                    const prop = trimmed.substring(0, colonIndex).trim();
                    const value = trimmed.substring(colonIndex + 1).trim();
                    props[prop] = value;
                }
            }
        }
    }
    return props;
}

/**
 * Escape special regex characters
 */
function escapeRegex(string) {
    return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

module.exports = {
    patchCSS
};
