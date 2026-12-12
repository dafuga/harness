import { expect, test } from 'vitest';
import { z } from 'zod';
import { subscriptionData } from '../src/commands/development-tooling/factory-command/factoryRunOutput';

const overlap = 'E_CROP_SECTION_OVERLAP';
const count = 'E_CROP_SHARED_SELECTOR_COUNT';
const crops = 'union bounding box crops';
const part = 'private-section';
const answer = JSON.stringify({ [crops]: { [part]: 'private-selector' } });

function parse(stepId: string, issues: [string[], string][]) {
	const schema = z
		.object({ [crops]: z.record(z.string(), z.string()) })
		.superRefine((value, ctx) => {
			for (const [path, diagnostic] of issues) {
				ctx.addIssue({ code: 'custom', path, params: { diagnostic }, message: value[crops][part] });
			}
		});
	const request = { stepId, schema, model: 'offline', effort: 'low', prompt: '', maxBudgetUsd: 0 };
	return () => subscriptionData(request, answer);
}

function mismatch(detail: string) {
	return expect.objectContaining({
		code: 'E_MODEL_OUTPUT',
		message: 'E_MODEL_OUTPUT: Codex response schema mismatch (' + detail + ').'
	});
}

test('retains the fixed section overlap code without reporting the crop map', () => {
	expect(parse('select-and-crop', [[[crops], overlap]])).toThrow(mismatch('1 issue, ' + overlap));
});

test('counts all issues but reports each trusted code only once', () => {
	const read = parse('select-and-crop', [
		[[crops], overlap],
		[[crops], overlap],
		[['private-selection', part, 'selector'], count],
		[[part], 'private-diagnostic']
	]);
	expect(read).toThrow(mismatch('4 issues, fields selector, ' + overlap + ', ' + count));
});

test('withholds lookalikes, unrelated paths and other steps', () => {
	for (const read of [
		parse('select-and-crop', [[[crops], overlap + '_private']]),
		parse('select-and-crop', [[[part], overlap]]),
		parse('select-and-crop', [[[part, crops], overlap]]),
		parse('review-crops', [[[crops], overlap]])
	]) {
		expect(read).toThrow(mismatch('1 issue'));
	}
});
