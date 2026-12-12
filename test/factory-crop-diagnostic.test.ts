import { expect, test } from 'vitest';
import { z } from 'zod';
import { subscriptionData } from '../src/commands/development-tooling/factory-command/factoryRunOutput';

const count = 'E_CROP_SHARED_SELECTOR_COUNT';

function read(stepId: string, field: string, diagnostic: string) {
	const schema = z.string().superRefine((selector, ctx) => {
		ctx.addIssue({
			code: 'custom',
			path: ['private part', field],
			message: selector,
			params: { diagnostic }
		});
	});
	const request = { stepId, schema, model: 'offline', effort: 'low', prompt: '', maxBudgetUsd: 0 };
	return () => subscriptionData(request, JSON.stringify('private selector, private sibling'));
}

test('reports only a fixed shared selector count diagnostic', () => {
	expect(read('select-and-crop', 'selector', count)).toThrowError(
		Object.assign(
			new Error(
				'E_MODEL_OUTPUT: Codex response schema mismatch (1 issue, fields selector, E_CROP_SHARED_SELECTOR_COUNT).'
			),
			{ code: 'E_MODEL_OUTPUT' }
		)
	);
});

test('withholds unrelated steps, fields and unrecognized diagnostics', () => {
	for (const attempt of [
		read('review-crops', 'selector', count),
		read('select-and-crop', 'width', count),
		read('select-and-crop', 'selector', count + '_private')
	]) {
		expect(attempt).toThrow(
			/^E_MODEL_OUTPUT: Codex response schema mismatch \(1 issue, fields (selector|width)\)\.$/
		);
	}
});
