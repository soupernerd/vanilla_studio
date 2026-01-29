const js = require('@eslint/js');

module.exports = [
    // Ignore patterns first
    {
        ignores: [
            'node_modules/**',
            'public/scripts/_archive/**',
            'public/vendor/**',
            '**/*.min.js',
            '**/*.bak',
            '**/*.backup.js'
        ]
    },
    // Base recommended rules
    js.configs.recommended,
    // Custom configuration
    {
        files: ['**/*.js'],
        languageOptions: {
            ecmaVersion: 2022,
            sourceType: 'script',
            globals: {
                // Node.js globals
                require: 'readonly',
                module: 'readonly',
                exports: 'readonly',
                __dirname: 'readonly',
                __filename: 'readonly',
                process: 'readonly',
                console: 'readonly',
                Buffer: 'readonly',
                setTimeout: 'readonly',
                setInterval: 'readonly',
                clearTimeout: 'readonly',
                clearInterval: 'readonly',
                // Browser globals
                window: 'readonly',
                document: 'readonly',
                localStorage: 'readonly',
                fetch: 'readonly',
                WebSocket: 'readonly',
                FileReader: 'readonly',
                FormData: 'readonly',
                URL: 'readonly',
                location: 'readonly',
                AbortController: 'readonly',
                AbortSignal: 'readonly',
                Event: 'readonly',
                crypto: 'readonly',
                Blob: 'readonly',
                MutationObserver: 'readonly',
                ResizeObserver: 'readonly',
                HTMLElement: 'readonly',
                // App-specific globals
                state: 'readonly',
                elements: 'readonly',
                debugLog: 'readonly',
                marked: 'readonly',
                CM: 'readonly',
                CodeMirror: 'readonly',
                // Cross-file function references (defined in other app-*.js files)
                connectWebSocket: 'readonly',
                sendWsPayload: 'readonly',
                addMessage: 'readonly',
                showThinking: 'readonly',
                hideThinking: 'readonly',
                loadFileIntoEditor: 'readonly',
                refreshFileTree: 'readonly',
                toggleHistoryView: 'readonly',
                openSettingsModal: 'readonly',
                readStoredKey: 'readonly',
                ensureAiSettingsReady: 'readonly',
                buildContextFiles: 'readonly',
                getOpenFileContext: 'readonly',
                queueChatMessage: 'readonly',
                markRequestComplete: 'readonly',
                insertChatMessage: 'readonly',
                linkifyFilePaths: 'readonly',
                updateAiHeader: 'readonly'
            }
        },
        rules: {
            // Warn on unused vars (common in dev, not always a bug)
            'no-unused-vars': ['warn', {
                argsIgnorePattern: '^_',
                varsIgnorePattern: '^_|^e$|^err$|^error$'
            }],
            // Critical errors only
            'no-undef': 'warn', // Many cross-file refs in browser
            'no-unreachable': 'error',
            'no-dupe-keys': 'error',
            'no-duplicate-case': 'error',
            'no-empty': 'off', // Often intentional
            'no-extra-semi': 'off',
            'no-func-assign': 'error',
            'no-redeclare': 'off',
            'valid-typeof': 'error',
            'eqeqeq': 'off', // Style preference
            'no-eval': 'error',
            'no-implied-eval': 'error',
            'no-new-func': 'error',
            'no-case-declarations': 'off' // Common pattern
        }
    }
];
