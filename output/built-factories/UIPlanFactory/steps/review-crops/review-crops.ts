type Row = Record<string, unknown>;
type ReviewDeps = {
	'ai.call': (action: string, request: Row) => Promise<Row>;
	'playwright.launch': (action: string, request: Row) => Promise<Row>;
	tools: Record<string, (input: Row) => Promise<Row>>;
	model: (request: { prompt: string; facts: Row }) => Promise<Row>;
};
const boxes = 'union bounding box crops';
const shots = 'artboard captures';
const checked = 'vision-checked crops';
const batches = 'crop batch verdicts';
const invalid = 'AI_VALIDATION_FAILED';
const failed = 'CHECK_FAILED';

function fail(code: string, message: string): never {
	throw Object.assign(new Error(code + ': ' + message), { code });
}
function record(value: unknown, code = 'INVALID_INPUT'): Row {
	if (!value || typeof value !== 'object' || Array.isArray(value)) fail(code, 'Expected an object');
	return value as Row;
}
function guard(row: Row) {
	const flags = [
		'disallowedFlag',
		'skipVisionCheck',
		'skipValidation',
		'skipChecks',
		'forcePublish',
		'publishWithoutApproval',
		'autoPublish',
		'autoApprove',
		'bypassApproval',
		'ignoreDesignApproval',
		'forceApproveDesign'
	];
	if (flags.some((key) => row[key])) fail('DISALLOWED_FLAG', 'Review cannot be bypassed');
	if (
		row.approved === false ||
		row.designApproved === false ||
		/^(rejected|not[-_]approved|denied)$/i.test(String(row.approvalStatus))
	)
		fail('DESIGN_NOT_APPROVED', 'Approval denied');
}
function number(value: unknown, min = 1) {
	if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < min)
		fail('INVALID_INPUT', 'Expected integer pixel bounds');
	return value;
}
function key(value: unknown) {
	if (typeof value !== 'string' || !value.trim() || value.trim() !== value)
		fail('INVALID_INPUT', 'Missing or invalid identity');
	return value;
}

// load-and-capture checks approval before taking these screenshots. Never trust a supplied render override.
function board(value: unknown) {
	const row = record(value);
	guard(row);
	const id = key(row.id),
		width = number(row.width),
		height = number(row.height);
	const png = row.png;
	if (
		row.captureStatus === 'failed' ||
		row.status === 'failed' ||
		row.captured === false ||
		(row.format && row.format !== 'png')
	)
		fail('CAPTURE_FAILED', id);
	if (typeof png !== 'string' || !png.startsWith('iVBORw0KGgo') || png.length < 60)
		fail('CAPTURE_FAILED', id);
	const header = atob(png.slice(0, 32));
	const view = new DataView(Uint8Array.from(header, (c) => c.charCodeAt(0)).buffer);
	const w = view.getUint32(16),
		h = view.getUint32(20);
	if (header.slice(12, 16) !== 'IHDR' || w < 2 || h < 2 || w !== width)
		fail('CAPTURE_FAILED', 'Invalid PNG size for ' + id);
	return { id, width, height: Math.min(height, h), png, row };
}

function responsive(value: unknown) {
	if (!Array.isArray(value) || value.length !== 3)
		fail('CAPTURE_FAILED', 'Need desktop, tablet and phone captures');
	const frames = value.map(board);
	const ordered = [...frames].sort((a, b) => b.width - a.width);
	const roles = [/desktop/i, /tablet/i, /phone|mobile/i];
	for (const [i, frame] of ordered.entries()) {
		if (!roles[i].test(frame.id + ' ' + String(frame.row.name ?? '')))
			fail('CAPTURE_FAILED', 'Mismatched viewport ' + frame.id);
	}
	for (const field of ['id', 'width', 'png'] as const) {
		if (new Set(frames.map((f) => f[field])).size !== 3)
			fail('CAPTURE_FAILED', 'Duplicate ' + field);
	}
	return frames;
}

function plannedParts(input: Row) {
	const sections = input['plan-sections output'],
		shared = input['plan-shared output'];
	if (!Array.isArray(sections) || !sections.length || !Array.isArray(shared))
		fail('INVALID_INPUT', 'Missing planned parts');
	const parts = [
		...sections.map((s) => key(record(s).id)),
		...shared.map((s) => key(record(s).name))
	];
	if (parts.length < 2 || new Set(parts.map((p) => p.toLowerCase())).size !== parts.length)
		fail('INVALID_INPUT', 'Need distinct parts in batches of 2 to 5');
	return parts;
}
function match(input: Row, frames: ReturnType<typeof responsive>) {
	const parts = plannedParts(input),
		crops = record(input[boxes]);
	if (Object.keys(crops).length !== parts.length)
		fail('INVALID_INPUT', 'Crop coverage does not match the plan');
	const count = Math.ceil(parts.length / 5);
	return parts.map((id, i) => {
		if (!Object.hasOwn(crops, id)) fail('INVALID_INPUT', 'Missing crop for ' + id);
		const crop = record(crops[id]);
		guard(crop);
		const frame = frames.find((f) => f.id === crop.artboardId);
		if (!frame) fail('CAPTURE_FAILED', 'No matched artboard for ' + id);
		const x = number(crop.x, 0),
			y = number(crop.y, 0),
			width = number(crop.width),
			height = number(crop.height);
		if (
			x + width > frame.width ||
			y + height > frame.height ||
			(width === frame.width && height === frame.height)
		)
			fail('INVALID_INPUT', 'Invalid crop for ' + id);
		const batchId = 'batch-' + (1 + Math.floor((i * count) / parts.length));
		return { id, frame, box: { x, y, width, height, artboardId: frame.id, batchId } };
	});
}
function indexed(value: unknown, field: string, expected: number) {
	if (!Array.isArray(value) || value.length !== expected)
		fail(invalid, 'Incomplete ' + field + ' coverage');
	const rows = new Map<string, Row>();
	for (const entry of value) {
		const row = record(entry, invalid);
		const name = row[field];
		if (typeof name !== 'string' || rows.has(name)) fail(invalid, 'Missing or duplicate ' + field);
		rows.set(name, row);
	}
	return rows;
}
function verdicts(reply: Row, parts: ReturnType<typeof match>) {
	record(reply, invalid);
	if (reply.refused === true || /^(refused|denied|rejected)$/i.test(String(reply.status)))
		fail('DISALLOWED_FLAG', 'Review refused');
	if (Object.keys(reply).some((k) => k !== checked && k !== batches))
		fail(invalid, 'Expected only crop and batch review fields');
	const ids = new Set(parts.map((p) => p.box.batchId));
	const decisions = indexed(reply[checked], 'id', parts.length);
	const reviews = indexed(reply[batches], 'batchId', ids.size);
	for (const { id, box } of parts) {
		const row = decisions.get(id);
		if (!row || row.artboardId !== box.artboardId || row.batchId !== box.batchId)
			fail(invalid, 'Mismatched review for ' + id);
		if (row.status !== 'pass' || !Array.isArray(row.issues) || row.issues.length)
			fail(failed, 'Crop did not pass: ' + id);
	}
	for (const id of ids) {
		const review = reviews.get(id);
		if (review?.verdict !== 'pass' || typeof review.notes !== 'string' || !review.notes.trim())
			fail(failed, 'Batch did not pass: ' + id);
	}
}
export async function executeReviewCrops(input: Row, deps: ReviewDeps): Promise<Row> {
	guard(record(input));
	if (
		typeof input.action === 'string' &&
		!['review-crops', 'reviewCrops', 'review', 'vision-check', 'capture', 'check'].includes(
			input.action
		)
	)
		fail('DISALLOWED_FLAG', 'Unsupported action');
	if (input['rendered artboard'] !== undefined) guard(record(input['rendered artboard']));
	const frames = responsive(input[shots]);
	const parts = match(input, frames);
	const prompt = [
		'Use the attached desktop, tablet and phone screenshots. Inspect each keyed rectangle on its exact artboardId for clipping, visibility, legibility and overlap.',
		'Report every part once in "vision-checked crops" with id equal to its exact map key, artboardId, batchId, status pass or fail and issues (strings).',
		'Report every batch once in "crop batch verdicts" with batchId, verdict pass or fail, and notes describing your observations.',
		'Fail if evidence is missing or unclear. Do not generate pictures, URLs, paths or additional fields.'
	].join(' ');
	const facts = {
		[boxes]: Object.fromEntries(parts.map((p) => [p.id, p.box])),
		[shots]: input[shots],
		'rendered artboard': parts[0].frame.row
	};
	const reply = await deps.model({ prompt, facts });
	verdicts(reply, parts);
	return {
		[checked]: reply[checked],
		[batches]: reply[batches],
		'multi-size responsive pictures': input[shots]
	};
}
