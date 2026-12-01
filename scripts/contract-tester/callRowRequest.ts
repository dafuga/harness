import type { CallOutcome, RequestSpec } from './callRowSchema.types';
import { materialize, readPath, show } from './callRowValues';
import type { ValueContext } from './callRowValues.types';
import type { Answer, Performed, RowLoader } from './callRowWorker.types';

/** The request the row describes. A JSON body is sent as JSON unless the row names another type. */
function buildRequest(spec: RequestSpec): Request {
	const headers = new Headers(spec.headers ?? {});
	let body: string | undefined;
	if (spec.body && 'json' in spec.body) {
		body = JSON.stringify(spec.body.json);
		if (!headers.has('content-type')) headers.set('content-type', 'application/json');
	} else if (spec.body) body = spec.body.text;
	return new Request(spec.url, { method: spec.method, headers, body });
}

/** The event handed to the handler: only what the row states, nothing made up. */
function buildEvent(spec: RequestSpec, context: ValueContext): Record<string, unknown> {
	return {
		...(materialize(spec.event ?? {}, context) as Record<string, unknown>),
		request: buildRequest(spec),
		url: new URL(spec.url),
		params: { ...(spec.params ?? {}) },
		locals: materialize(spec.locals ?? {}, context),
		platform: spec.platform === undefined ? undefined : materialize(spec.platform, context)
	};
}

function isJson(type: string | undefined): boolean {
	return /[/+]json\b/i.test(type ?? '');
}

/** A response as row data: status, headers by lower-case name, the text, and JSON when it is JSON. */
async function readResponse(response: Response): Promise<Answer> {
	const headers = Object.fromEntries(response.headers.entries());
	const text = await response.text();
	const answer: Answer = { status: response.status, headers, text };
	if (!isJson(headers['content-type'])) return answer;
	try {
		answer.json = JSON.parse(text) as unknown;
	} catch {
		// Not JSON after all: the row reads `text`.
	}
	return answer;
}

/**
 * What SvelteKit's `redirect()` or `error()` threw, as the answer it stands for. The classes are
 * asked of the `@sveltejs/kit` the handler itself imports; any other thrown value is not an answer.
 */
async function thrownAnswer(thrown: unknown, loader: RowLoader): Promise<Answer | null> {
	const kit = await loader.loadPackage('@sveltejs/kit').catch(() => null);
	const is = (test: unknown) => typeof test === 'function' && test(thrown) === true;
	const status = Number(readPath(thrown, ['status']));
	if (is(kit?.isRedirect)) {
		return { status, headers: { location: String(readPath(thrown, ['location'])) }, text: '' };
	}
	if (!is(kit?.isHttpError)) return null;
	const body = readPath(thrown, ['body']);
	return { status, headers: {}, text: JSON.stringify(body), json: body };
}

/** Calls an endpoint handler with the row's request and reads its answer. */
export async function answerRequest(
	handler: (args: unknown[]) => unknown,
	spec: RequestSpec,
	context: ValueContext,
	loader: RowLoader
): Promise<Performed | CallOutcome> {
	let returned: unknown;
	try {
		returned = await handler([buildEvent(spec, context)]);
	} catch (thrown) {
		const answer = await thrownAnswer(thrown, loader);
		if (!answer) throw thrown;
		return { ok: true, value: answer };
	}
	if (returned instanceof Response) return { ok: true, value: await readResponse(returned) };
	const reason = `The handler returned ${show(returned)}, not a Response.`;
	return { verdict: 'refused', stage: 'action', reason };
}
