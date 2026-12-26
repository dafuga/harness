import {
	normalizeOptionalPreviewHost,
	normalizePreviewHost,
	optionalFields,
	parsePreviewBody,
	refusedPreview,
	textField
} from './projectPreviewValidation';

const readQueryKeys = ['version', 'host', 'part', 'page'];
const controlChars = /[\p{Cc}]/u;
const maxQueryValue = 2_048;
const queryMaxByKey: Record<string, number> = { version: 64, part: 120, page: 120 };

function parseCommentQueryValue(key: string, value: string): string {
	if (!value.trim() || value.length > maxQueryValue || controlChars.test(value))
		throw refusedPreview();
	if (key === 'host') return normalizePreviewHost(value, 253);
	if (value.trim().length > (queryMaxByKey[key] ?? 120)) throw refusedPreview();
	return value;
}

export function parseCommentQuery(query: string): Record<string, string> {
	if (!query || query.includes(';') || /^&|&$|&&/.test(query)) throw refusedPreview();
	if (query === 'refresh=1') return { refresh: '1' };
	const params = new URLSearchParams(query);
	const out: Record<string, string> = {};
	for (const key of params.keys()) {
		if (!readQueryKeys.includes(key) || params.getAll(key).length !== 1) throw refusedPreview();
		out[key] = parseCommentQueryValue(key, params.get(key) ?? '');
	}
	if (!out.version) throw refusedPreview();
	return out;
}

export function parseCreateCommentBody(raw: string): Record<string, unknown> {
	const allowed = [
		'commentId',
		'partId',
		'pageId',
		'versionId',
		'title',
		'body',
		'expectedRevision',
		'host',
		'idempotencyKey',
		'sendToSession',
		'compareVersion'
	];
	const row = parsePreviewBody(raw, allowed);
	if (row.sendToSession !== undefined && typeof row.sendToSession !== 'boolean')
		throw refusedPreview();
	const host = normalizeOptionalPreviewHost(row.host);
	return {
		commentId: textField(row, 'commentId', 120),
		partId: textField(row, 'partId', 120),
		pageId: textField(row, 'pageId', 120),
		versionId: textField(row, 'versionId', 64),
		body: textField(row, 'body', 4_000),
		expectedRevision: textField(row, 'expectedRevision', 64),
		...optionalFields(row, [
			['title', 0, 160],
			['idempotencyKey', 8, 128],
			['compareVersion', 1, 80]
		]),
		...(host !== undefined ? { host } : {}),
		...(row.sendToSession !== undefined ? { sendToSession: row.sendToSession } : {})
	};
}
