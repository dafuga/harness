import type { ResponseData } from './callRowValues.types';

const KEYS = ['status', 'headers', 'json', 'text'];

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Says whether the data of a `$response` marker can be made into a response exactly. */
export function isResponseData(raw: unknown): raw is ResponseData {
	if (!isRecord(raw) || Object.keys(raw).some((key) => !KEYS.includes(key))) return false;
	const { status = 200, headers = {} } = raw;
	const statusFits = Number.isInteger(status) && Number(status) >= 200 && Number(status) <= 599;
	const headersFit =
		isRecord(headers) && Object.values(headers).every((value) => typeof value === 'string');
	const oneBody = !(Object.hasOwn(raw, 'json') && Object.hasOwn(raw, 'text'));
	const textFits = raw.text === undefined || typeof raw.text === 'string';
	return statusFits && headersFit && oneBody && textFits;
}

/** A fresh response for every use: a body can be read only once. */
export function makeResponse(data: ResponseData): Response {
	const headers = new Headers(data.headers ?? {});
	const init = { status: data.status ?? 200, headers };
	if (!Object.hasOwn(data, 'json')) return new Response(data.text ?? null, init);
	if (!headers.has('content-type')) headers.set('content-type', 'application/json');
	return new Response(JSON.stringify(data.json), init);
}
