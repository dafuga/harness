import { expect, test, vi } from 'vitest';
import { executePrepareTargetsAndJudge as prepare } from './steps/prepare-targets-and-judge/prepare-targets-and-judge';

const plan = { name: 'Inbox', target: 'page', parts: ['top', { name: 'Badge' }] };
const input = { 'settled-plan': plan, target: 'page' };
const prepared = [
	{ part: 'top', target: 'src/Top.svelte', content: 'Inbox title' },
	{ part: 'Badge', target: 'src/Badge.svelte', content: 'Unread count' }
];
const judgeRows = prepared.map((row) => ({ ...row, status: 'pending-review' }));
const reply = { ok: true, prepared, judgeRows };

test('forwards the exact prepared files and plan-bound review rows to code and review', async () => {
	const target = vi.fn(async () => reply);
	const result = await prepare(input, { target });
	expect(target).toHaveBeenCalledWith('prepare', { targets: ['page'], plan });
	expect(result['prepared-targets']).toEqual(prepared);
	expect(result['judge-rows'], 'must preserve the adapter review evidence').toEqual(judgeRows);
});

test.each([
	{ ok: true },
	{ ...reply, ok: undefined },
	{ ...reply, prepared: [] },
	{ ...reply, prepared: ['page'] },
	{ ...reply, judgeRows: undefined },
	{ ...reply, judgeRows: [] },
	{ ...reply, judgeRows: [judgeRows[0], judgeRows[0]] },
	{ ...reply, judgeRows: [judgeRows[0], { ...judgeRows[1], target: 'src/Other.svelte' }] },
	{ ...reply, judgeRows: [judgeRows[0], { ...judgeRows[1], part: 'unplanned' }] }
])('refuses incomplete or mismatched live evidence %#', async (value) => {
	await expect(prepare(input, { target: async () => value })).rejects.toMatchObject({
		code: 'BUILD_CANCELLED'
	});
});

test('preserves declared preparation failures and masks undeclared codes', async () => {
	await expect(
		prepare(input, {
			target: async () => ({ ok: false, code: 'INVALID_BUILD_REQUEST' })
		})
	).rejects.toMatchObject({ code: 'INVALID_BUILD_REQUEST' });
	await expect(
		prepare(input, {
			target: async () => {
				throw Object.assign(new Error('refused'), { code: 'UNKNOWN' });
			}
		})
	).rejects.toMatchObject({ code: 'BUILD_CANCELLED' });
});

test('mock rows use only remaining parts and the requested target', async () => {
	const result = await prepare(
		{
			...input,
			'validated-request': { mock: true },
			'settled-plan': { ...plan, plannedParts: ['done', ...plan.parts] }
		},
		{ target: async () => ({ ok: true }) }
	);
	expect(result['prepared-targets']).toEqual(['page']);
	expect(result['judge-rows']).toMatchObject([
		{ part: 'top', target: 'page' },
		{ part: 'Badge', target: 'page' }
	]);
});
