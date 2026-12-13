import { PNG } from 'pngjs';
import { test, expect, vi } from 'vitest';
import { executeReviewCrops } from './review-crops';

const cuts = 'union bounding box crops';
const shots = 'artboard captures';
const checked = 'vision-checked crops';
const batches = 'crop batch verdicts';
const pictures = 'multi-size responsive pictures';
const board = (id: string, width: number, height = 64) => {
	const image = new PNG({ width, height });
	image.data.fill(Buffer.from([width % 255, 43, 105, 255]));
	return { id, width, height, format: 'png', png: PNG.sync.write(image).toString('base64') };
};
const captures = [board('hub-desktop', 1280), board('hub-tablet', 900), board('hub-phone', 390)];
const header = { artboardId: 'hub-tablet', x: 10, y: 15, width: 220, height: 30 };
const badge = { artboardId: 'hub-phone', x: 0, y: 0, width: 36, height: 36 };
const inputs = {
	[shots]: captures,
	[cuts]: { header, Badge: badge },
	'plan-sections output': [{ id: 'header' }],
	'plan-shared output': [{ name: 'Badge' }]
};
const rows = [
	{ id: 'header', artboardId: 'hub-tablet' },
	{ id: 'Badge', artboardId: 'hub-phone' }
].map((r) => ({ ...r, status: 'pass', batchId: 'batch-1', issues: [] }));
const verdict = {
	batchId: 'batch-1',
	verdict: 'pass',
	notes: 'No clipped text or overlap in either box'
};
const reply = { [checked]: rows, [batches]: [verdict] };
function review(data: Record<string, unknown>, result: Record<string, unknown>) {
	const model = vi.fn(async (_req: { prompt: string; facts: Record<string, unknown> }) => result);
	const unused = async () => {
		throw Error('unexpected outside action');
	};
	const promise = executeReviewCrops(data, {
		model,
		'ai.call': unused,
		'playwright.launch': unused,
		tools: {}
	});
	return { model, promise };
}
test('reviews actual artboards and returns the three source pictures without asking a model for pixels', async () => {
	const { model, promise } = review(inputs, reply);
	const output = await promise;
	expect(output[pictures]).toEqual(captures);
	expect(model).toHaveBeenCalledOnce();
	const { facts } = model.mock.calls[0][0];
	expect(facts[shots]).toEqual(captures);
	expect(facts['rendered artboard']).toEqual(captures[1]);
	expect(facts[cuts]).toEqual({
		header: { ...header, batchId: 'batch-1' },
		Badge: { ...badge, batchId: 'batch-1' }
	});
	expect(output[checked]).toMatchObject(rows);
	expect(output[batches]).toEqual([verdict]);
});
test.each([
	['missing phone', { [shots]: captures.slice(0, 2) }],
	['wrong height', { [shots]: [captures[0], { ...captures[1], height: 65 }, captures[2]] }],
	['unapproved', { [shots]: [captures[0], { ...captures[1], approved: false }, captures[2]] }],
	[
		'failed capture',
		{ [shots]: [captures[0], { ...captures[1], captureStatus: 'failed' }, captures[2]] }
	],
	['missing bytes', { [shots]: [captures[0], { ...captures[1], png: '' }, captures[2]] }],
	[
		'placeholder',
		{ [shots]: [captures[0], { ...captures[1], png: board('placeholder', 1, 1).png }, captures[2]] }
	],
	['duplicate artboard', { [shots]: [captures[0], captures[0], captures[2]] }],
	['unknown board', { [cuts]: { header: { ...header, artboardId: 'missing' }, Badge: badge } }],
	['out of bounds', { [cuts]: { header: { ...header, x: 899 }, Badge: badge } }],
	[
		'entire board',
		{ [cuts]: { header: { ...header, x: 0, y: 0, width: 900, height: 64 }, Badge: badge } }
	],
	['missing shared part', { [cuts]: { header } }],
	['wrong key', { [cuts]: { header, badge } }],
	['bypass', { skipVisionCheck: true }]
] as const)('rejects %s before asking the reviewer', async (_, patch) => {
	const { model, promise } = review({ ...inputs, ...patch }, reply);
	await expect(promise).rejects.toThrow();
	expect(model).not.toHaveBeenCalled();
});
test.each([
	['missing part', { [checked]: rows.slice(0, 1) }],
	['duplicated part', { [checked]: [rows[0], rows[0]] }],
	['unknown part', { [checked]: [rows[0], { ...rows[1], id: 'extra' }] }],
	['mismatched board', { [checked]: [rows[0], { ...rows[1], artboardId: 'hub-desktop' }] }],
	['wrong batch', { [checked]: [rows[0], { ...rows[1], batchId: 'batch-2' }] }],
	['failed crop', { [checked]: [rows[0], { ...rows[1], status: 'fail' }] }],
	['unresolved issue', { [checked]: [rows[0], { ...rows[1], issues: ['clipped'] }] }],
	['missing batch', { [batches]: [] }],
	['repeated batch', { [batches]: [verdict, verdict] }],
	['failed batch', { [batches]: [{ ...verdict, verdict: 'fail' }] }],
	['no observation', { [batches]: [{ ...verdict, notes: ' ' }] }],
	['model refusal', { refused: true }],
	['model-provided pictures', { [pictures]: [{ png: 'invented' }] }]
] as const)('rejects %s from the reviewer', async (_, patch) => {
	const { model, promise } = review(inputs, { ...reply, ...patch });
	await expect(promise).rejects.toThrow();
	expect(model).toHaveBeenCalledOnce();
});

test('selection rejects an unapproved phone before exposing any viewport to the model', async () => {
	const { executeSelectAndCrop } = await import('../select-and-crop/select-and-crop');
	const model = vi.fn(async () => ({}));
	const data = {
		...inputs,
		'DOM element inventory': ['header', 'Badge'],
		[shots]: [...captures.slice(0, 2), { ...captures[2], approved: false }]
	};
	await expect(
		executeSelectAndCrop(data, { model, 'ai.call': model, tools: {} })
	).rejects.toMatchObject({ code: 'DESIGN_NOT_APPROVED' });
	expect(model).not.toHaveBeenCalled();
});
