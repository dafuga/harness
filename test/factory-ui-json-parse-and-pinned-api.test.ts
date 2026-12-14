import { describe, expect, it } from 'vitest';
import { repairUiCode } from '../src/commands/development-tooling/factory-command/factoryRunUiPrompt';
import { uiTargetApiIssues } from '../src/commands/development-tooling/factory-command/factoryRunUiTargetApis';

describe('Gap 3: free JSON parse repair (no wasted attempt) and exact pinned API declaration', () => {
	it('runs a free JSON syntax repair call on unterminated JSON string without consuming a build attempt', async () => {
		const seenPrompts: Array<{ attempt: number; prompt: string }> = [];
		let callCount = 0;

		const res = await repairUiCode(
			'Build ProjectPageDetail',
			async (prompt, attempt) => {
				seenPrompts.push({ attempt, prompt });
				callCount += 1;
				if (callCount === 1) {
					// Simulates Hydrogen returning a truncated / unterminated JSON string on attempt 0
					return {
						output: { 'ui-part-code': '{"files":[{"path":"src/pages/ProjectPageDetail.svelte","content":"<main>' },
						issues: [
							'Invalid UI file bundle. Expected JSON with Svelte files.',
							'Invalid ui-part-code JSON bundle: JSON Parse error: Unterminated string'
						]
					};
				}
				// Free parse-repair succeeds on the exact same attempt 0
				return {
					output: { 'ui-part-code': '{"files":[{"path":"src/pages/ProjectPageDetail.svelte","content":"<main></main>"}]}' },
					issues: []
				};
			},
			2
		);

		expect(callCount).toBe(2);
		expect(seenPrompts[0].attempt).toBe(0);
		expect(seenPrompts[1].attempt).toBe(0);
		expect(seenPrompts[1].prompt).toContain('JSON syntax repair ONLY (does not count as a build attempt)');
		expect(res.issues).toEqual([]);
		expect(res.repairAttempts).toEqual([{ attempt: 0, status: 'passed' }]);
	});

	it('does not emit a spurious pinned-API error when ui-part-code is unparseable JSON (Attempt 3)', () => {
		const brokenJson = '{"files":[{"path":"src/pages/ProjectPageDetail.svelte","content":"<main>';
		const issues = uiTargetApiIssues('/tmp', 'HEAD', {}, brokenJson);
		expect(issues).toEqual([]);
	});
});
