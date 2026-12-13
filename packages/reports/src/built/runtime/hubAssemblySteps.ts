import type {
	HubAdapter,
	HubAssemblyBinding,
	HubAssemblyFailure,
	HubAssemblyFailureCode,
	HubStepExecute
} from './hubAssemblyRuntime.types';

/** Rejection raised by a resolved action prop; `code` is a failure code, never response data. */
export class HubAssemblyError extends Error {
	readonly code: HubAssemblyFailureCode;
	constructor(code: HubAssemblyFailureCode, message: string) {
		super(message);
		this.name = 'HubAssemblyError';
		this.code = code;
	}
}

export function bindingFailure(
	binding: HubAssemblyBinding,
	code: HubAssemblyFailureCode,
	message: string
): HubAssemblyFailure {
	return {
		target: binding.target,
		prop: binding.prop,
		factory: binding.factory,
		step: binding.step,
		code,
		message
	};
}

export type ApiRequest = { kind: 'local' } | { kind: 'http'; method: string; path: string };

/** Only "local only" or a plan `METHOD /api/...` request may reach the adapter. */
export function parseApiRequest(value: string): ApiRequest | null {
	if (value === 'local only') return { kind: 'local' };
	const match = /^(GET|POST|PUT|PATCH|DELETE) (\/api\/[^\s]*)$/.exec(value);
	return match ? { kind: 'http', method: match[1] as string, path: match[2] as string } : null;
}

/** The module path a binding row must name for its factory/step. Checked as a string, never loaded. */
export function expectedModule(binding: HubAssemblyBinding): string {
	return `output/built-factories/${binding.factory}/steps/${binding.step}/${binding.step}.ts`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Step input bag: a record is used as-is; a scalar response is wrapped under the port name. */
function stepInput(data: unknown, port: string): Record<string, unknown> {
	return isRecord(data) ? data : { [port]: data };
}

export async function fetchInput(
	binding: HubAssemblyBinding,
	apiRequest: ApiRequest,
	adapter: HubAdapter
): Promise<Record<string, unknown>> {
	if (apiRequest.kind === 'local') {
		const input = adapter.localInput?.(binding);
		if (input === undefined) {
			throw new HubAssemblyError(
				'LOCAL_INPUT_MISSING',
				`no local input supplied for ${binding.factory}/${binding.step}`
			);
		}
		return input;
	}
	try {
		return stepInput(
			await adapter.request({ method: apiRequest.method, path: apiRequest.path }),
			binding.port
		);
	} catch (error) {
		if (error instanceof HubAssemblyError) throw error;
		throw new HubAssemblyError(
			'ADAPTER_ERROR',
			`${binding.factory}/${binding.step} request failed`
		);
	}
}

export async function runStep(
	binding: HubAssemblyBinding,
	step: HubStepExecute,
	input: Record<string, unknown>
): Promise<Record<string, unknown>> {
	try {
		const output: unknown = await step(input);
		if (!isRecord(output)) {
			throw new HubAssemblyError(
				'STEP_ERROR',
				`${binding.factory}/${binding.step} returned no object`
			);
		}
		return output;
	} catch (error) {
		if (error instanceof HubAssemblyError) throw error;
		const code = (error as { code?: unknown } | null)?.code;
		throw new HubAssemblyError(
			'STEP_ERROR',
			`${binding.factory}/${binding.step} failed${typeof code === 'string' ? `: ${code}` : ''}`
		);
	}
}

/** Output at the binding port, else the single output entry; undefined when neither exists. */
export function outputValue(output: Record<string, unknown>, port: string): unknown {
	if (port in output && output[port] !== undefined) return output[port];
	const keys = Object.keys(output);
	return keys.length === 1 ? output[keys[0] as string] : undefined;
}

/** Field props accept displayable scalars only; objects/arrays never reach a prop. */
export function scalarProp(binding: HubAssemblyBinding, value: unknown): string | number {
	if (value === undefined) {
		throw new HubAssemblyError(
			'OUTPUT_MISSING',
			`${binding.factory}/${binding.step} produced no ${binding.port} output`
		);
	}
	if (typeof value !== 'string' && !(typeof value === 'number' && Number.isFinite(value))) {
		throw new HubAssemblyError(
			'OUTPUT_NOT_SCALAR',
			`${binding.factory}/${binding.step} output is not a displayable scalar`
		);
	}
	return value;
}

/**
 * Request descriptor a step may return: an /api/ method+path, executed via the
 * adapter. A record `body` rides along unchanged for writes such as the
 * tracker answer; the adapter validates it before anything is sent.
 */
function requestDescriptor(
	value: unknown
): { method: string; path: string; body?: unknown } | null {
	if (!isRecord(value)) return null;
	const method = value.method;
	const path = value.path ?? value.url ?? value.endpoint;
	if (typeof method !== 'string' || typeof path !== 'string') return null;
	const upper = method.toUpperCase();
	if (!/^(GET|POST|PUT|PATCH|DELETE)$/.test(upper)) return null;
	const clean = path.split(/[?#]/)[0] ?? '';
	if (!clean.startsWith('/api/')) return null;
	return isRecord(value.body) ? { method: upper, path, body: value.body } : { method: upper, path };
}

/**
 * Action prop body: fetch the step input, run the real step, then await any
 * request descriptor it returns. Resolves only after both succeed.
 */
export function actionProp(
	binding: HubAssemblyBinding,
	apiRequest: ApiRequest,
	step: HubStepExecute,
	adapter: HubAdapter
): () => Promise<void> {
	return async () => {
		const output = await runStep(binding, step, await fetchInput(binding, apiRequest, adapter));
		const descriptor = requestDescriptor(outputValue(output, binding.port));
		if (!descriptor) return;
		try {
			await adapter.request(descriptor);
		} catch {
			throw new HubAssemblyError(
				'ADAPTER_ERROR',
				`${binding.factory}/${binding.step} request ${descriptor.method} ${descriptor.path} failed`
			);
		}
	};
}
