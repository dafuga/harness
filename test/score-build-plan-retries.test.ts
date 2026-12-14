import { expect, it } from 'vitest';
import type { Page } from '../scripts/score-build-plan/inputs';
import type { ModelStep } from '../scripts/score-build-plan/callReport';
import { withRetry } from '../scripts/score-build-plan/retries';

const step: ModelStep = { stage: 'data', attempt: 1, model: 'small', minutes: 1, costUsd: 0.1 };
const final = { name: 'Final store', status: 'reuse', unit: '2' };
const run = { proposal: { data: [final], parts: [] } };
const page: Page = {
	name: 'Page',
	target: 'page',
	sourceRevision: 'src',
	buildRevision: 'build',
	artboard: 'art',
	artboardBlob: 'blob',
	parts: [],
	data: [{ id: 'store', name: final.name, usedBy: [], status: final.status }]
};
function retry(rows: unknown) {
	return { measurement: step, validation: 'Missing another unit', output: { data: rows } };
}

it('retains the earlier decision when the same numeric binding was later renamed', () => {
	const row = { ...final, name: 'Earlier title', status: 'adapt' };
	expect(withRetry(step, retry([row]), run, page)).toMatchObject({
		retried: true,
		units: [{ id: 'store', status: 'adapt' }]
	});
});

it('keeps malformed or ambiguous retry selections unscored', () => {
	expect(withRetry(step, retry([{ name: 'bad' }]), run, page).unavailable).toBe(
		'Invalid selection format'
	);
	expect(withRetry(step, retry([{ ...final, unit: '99' }]), run, page).unavailable).toContain(
		'Unresolved'
	);
	expect(withRetry(step, retry([final, final]), run, page).unavailable).toBe('Duplicate selection');
});

it('rejects sidecars filed under another model attempt', () => {
	expect(() =>
		withRetry(step, { ...retry([final]), measurement: { ...step, attempt: 2 } }, run, page)
	).toThrow('attempt');
});
