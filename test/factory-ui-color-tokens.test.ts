import { resolve } from 'node:path';
import { describe, expect, test } from 'vitest';
import { uiColorTokenIssues } from '../src/commands/development-tooling/factory-command/uiColorTokenCheck';

const ROOT = resolve(import.meta.dirname, '..');
const PAGE = 'packages/reports/src/built/pages/HubTaskDetailPage.svelte';

function bundle(css: string) {
	return JSON.stringify({
		files: [{ path: PAGE, content: `<main data-part="HubTaskDetailPage"><button>Open chat</button></main><style>${css}</style>` }]
	});
}

describe('uiColorTokenIssues', () => {
	test('rejects var(--hx-color-primary, #f3c33b) mismatched fallback and brown-on-black button', () => {
		const issues = uiColorTokenIssues(
			ROOT,
			bundle('.btn { background: var(--hx-color-primary, #f3c33b); color: #0d1a26; }')
		);
		expect(issues.some((i) => i.includes('var(--hx-color-primary, #f3c33b)') && i.includes('#755200'))).toBe(true);
		expect(issues.some((i) => i.includes('--hx-color-primary-gold') && i.includes('--hx-color-primary-gold-ink'))).toBe(true);
	});

	test('rejects mismatched literal fallback on muted text token', () => {
		const issues = uiColorTokenIssues(
			ROOT,
			bundle('.meta { color: var(--hx-color-text-muted, #5a6674); }')
		);
		expect(issues).toHaveLength(1);
		expect(issues[0]).toContain('var(--hx-color-text-muted, #5a6674)');
		expect(issues[0]).toContain('#505c69');
	});

	test('rejects --hx-color-primary-gold background paired with white contrast text', () => {
		const issues = uiColorTokenIssues(
			ROOT,
			bundle('.btn { background: var(--hx-color-primary-gold); color: var(--hx-color-primary-contrast); }')
		);
		expect(issues).toHaveLength(1);
		expect(issues[0]).toContain('--hx-color-primary-gold-ink');
	});

	test('accepts Option B gold action token pair and clean token references', () => {
		const issues = uiColorTokenIssues(
			ROOT,
			bundle(
				'.btn { background: var(--hx-color-primary-gold); color: var(--hx-color-primary-gold-ink); border: 1px solid var(--hx-color-primary-gold-line); }' +
				'.btn:hover { background: var(--hx-color-primary-gold-hover); color: var(--hx-color-primary-gold-ink); }' +
				'.meta { color: var(--hx-color-text-muted); }'
			)
		);
		expect(issues).toEqual([]);
	});
});
