import { describe, expect, it } from 'vitest';
import {
	closestValidToken,
	loadAllHubTokens,
	uiColorTokenIssues,
	validHubTokensPromptLines
} from '../src/commands/development-tooling/factory-command/uiColorTokenCheck';

const ROOT = process.cwd();

describe('unknown var(--hx-*) token guard and dynamic Hub token prompt list', () => {
	it('refuses invented --hx-font-sans and --hx-font-mono with closest valid token suggestions', () => {
		const bundle = JSON.stringify({
			files: [
				{
					path: 'packages/reports/src/built/components/ScheduledCard.svelte',
					content: `<article>Hi</article><style>article{font-family:var(--hx-font-sans)}code{font-family:var(--hx-font-mono)}</style>`
				}
			]
		});
		const issues = uiColorTokenIssues(ROOT, bundle);
		expect(issues.some((i) => i.includes('var(--hx-font-sans)') && i.includes('var(--hx-font-family-sans)'))).toBe(true);
		expect(issues.some((i) => i.includes('var(--hx-font-mono)') && i.includes('var(--hx-font-family-code)'))).toBe(true);
	});

	it('accepts valid shared Hub tokens and ignores commented-out unknown tokens', () => {
		const bundle = JSON.stringify({
			files: [
				{
					path: 'packages/reports/src/built/components/ScheduledCard.svelte',
					content: `<article>Hi</article><style>/* var(--hx-font-sans) */ article{font-family:var(--hx-font-family-sans);background:var(--hx-color-surface-card);color:var(--hx-color-text);padding:var(--hx-space-16);border-radius:var(--hx-radius-panel)}code{font-family:var(--hx-font-family-code)}</style>`
				}
			]
		});
		expect(uiColorTokenIssues(ROOT, bundle)).toEqual([]);
	});

	it('builds the valid token prompt list dynamically from the repo CSS source', () => {
		const all = loadAllHubTokens(ROOT);
		expect(all.has('--hx-font-family-sans')).toBe(true);
		expect(all.has('--hx-font-family-code')).toBe(true);
		expect(closestValidToken('--hx-font-sans', all)).toBe('--hx-font-family-sans');
		expect(closestValidToken('--hx-font-mono', all)).toBe('--hx-font-family-code');

		const lines = validHubTokensPromptLines(ROOT);
		expect(lines).toContain('--hx-font-family-sans');
		expect(lines).toContain('--hx-font-family-code');
		expect(lines).toContain('--hx-color-surface-card');
		expect(lines).toContain('--hx-space-16');
		expect(lines).toContain('--hx-radius-panel');
	});
});
