import { describe, expect, it } from 'vitest';
import { sanitizeText } from '../../src/lib/projects-sessions/project-overview/projectOverviewPrivacy';

/** Credential forms the sanitizer must redact, with their exact sanitized text. */
const CREDENTIAL_CASES: [string, string, string][] = [
	[
		'private key block',
		'Begin copy:\n-----BEGIN PRIVATE KEY-----\nZmljdHVyZS1rZXk=\n-----END PRIVATE KEY-----',
		'Begin copy:\n[redacted]'
	],
	['quoted password with spaces', 'password = "two words here"', '[redacted]'],
	['single-quoted token', "token: 'abc def ghi'", '[redacted]'],
	['JSON api_key field', '{"api_key":"abc123xyz"}', '{"[redacted]}'],
	['JSON camelCase field', '{"accessToken": "tok-123"}', '{"[redacted]}'],
	[
		'URL code parameter',
		'https://example.invalid/hook?code=abc123&x=1',
		'https://example.invalid/hook[redacted]&x=1'
	],
	[
		'URL access_token parameter',
		'https://example.invalid/cb?access_token=zzz&state=ok',
		'https://example.invalid/cb[redacted]&state=ok'
	],
	['Authorization Basic header', 'Authorization: Basic dXNlcjpwYXNz', '[redacted]'],
	['Authorization Bearer header', 'Authorization: Bearer abc.def.ghi', '[redacted]'],
	['padded Basic value', 'Basic dXNlcjpwYXNzd29yZA==', '[redacted]'],
	['JWT', 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.c2lnbmF0dXJl', '[redacted]'],
	['environment assignment', 'DB_PASSWORD=hunter2 run', '[redacted] run'],
	['access key assignment', 'accessKey=AKIAABCDEFGHIJKLMNOP', '[redacted]'],
	[
		'GitHub token in a note',
		'Checked CI with ghp_abcdefghijklmnopqrstuvwxyz0123456789',
		'Checked CI with [redacted]'
	],
	['labelled password', 'mb2 password: hunter22', 'mb2 [redacted]'],
	['URL token query', 'box?token=abc123def456', 'box?[redacted]'],
	// Deliberate over-match: a "Token:" label is treated as a credential, so its next word also goes.
	['conservative token label', 'Token: refresh flow', '[redacted] flow']
];

/** Public titles, public URLs and relative paths, with credential or location shapes, that stay readable. */
const PUBLIC_TITLES = [
	'Pick Stripe or Paddle?',
	'Rotate logs',
	'Secretary: Ann',
	'Needs API key from vendor',
	'Write token economy docs',
	'Basic security review',
	'api key: rotate',
	'private key: rotate',
	'Read https://example.invalid/docs/home',
	'Open packages/reports/src/tmp/file.ts'
];

/** Local callbacks, file URLs and absolute runtime paths that must never reach a browser or publisher. */
const RUNTIME_LOCATION_CASES: [string, string, string][] = [
	['localhost callback', 'Wait http://localhost:3000/cb now', 'Wait [redacted] now'],
	['loopback callback', 'Hook http://127.0.0.1:8787/hook', 'Hook [redacted]'],
	['IPv6 loopback callback', 'Hook http://[::1]:8787/hook', 'Hook [redacted]'],
	['private hosts', 'Hit http://10.1.1.1 and http://192.168.1.2', 'Hit [redacted] and [redacted]'],
	['file URL', 'Open file:///Users/example/a.md today', 'Open [redacted] today'],
	['home paths', 'Saved /Users/a/b.md and /home/a/c.md', 'Saved [redacted] and [redacted]'],
	['temp paths', 'Log /private/tmp/o.log and /var/folders/ab/T', 'Log [redacted] and [redacted]'],
	['Windows drive path', 'Saved to C:\\Users\\example\\plan.md', 'Saved to [redacted]'],
	['quoted path with spaces', 'Open "/Users/example/My Project/a.md" next', 'Open [redacted] next'],
	['quoted Windows path', "Open 'C:\\Users\\Example Name\\a.md' next", 'Open [redacted] next']
];

describe('sanitizeText credential matrix', () => {
	it.each(CREDENTIAL_CASES)('redacts %s', (_label, input, output) => {
		expect(sanitizeText(input)).toBe(output);
	});

	it.each(RUNTIME_LOCATION_CASES)('redacts runtime location %s', (_label, input, output) => {
		expect(sanitizeText(input)).toBe(output);
	});

	it.each(PUBLIC_TITLES)('keeps the public text %s', (title) => {
		expect(sanitizeText(title)).toBe(title);
	});
});
