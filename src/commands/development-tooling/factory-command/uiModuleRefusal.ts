// @harness-uid u_svh6imt5kc
const candidates = new WeakMap<Error, string>();
const markers = new Set([
	'INVALID_MARKER',
	'DUPLICATE_MARKER',
	'MISSING_MARKER',
	'WRONG_PLACEMENT'
]);

export function moduleCandidateReason(error: unknown) {
	return error instanceof Error ? candidates.get(error) : undefined;
}

// An internal compiler exception or loading failure must not buy another generation.
function sourceDiagnostic(error: unknown) {
	return (
		error instanceof Error &&
		error.name === 'CompileError' &&
		'code' in error &&
		typeof error.code === 'string' &&
		/^[a-z][a-z0-9_]+$/.test(error.code) &&
		'position' in error &&
		Array.isArray(error.position) &&
		error.position.length === 2 &&
		error.position.every(Number.isSafeInteger)
	);
}

export function refuse(reason: string, cause?: unknown): never {
	const code = 'MODULE_UNIT_TESTS_FAILED';
	const error = Object.assign(new Error(code + ': ' + reason), { code, reason });
	if (markers.has(reason) || (reason === 'COMPILE_FAILED' && sourceDiagnostic(cause)))
		candidates.set(error, reason);
	throw error;
}

export function validate<T>(reason: string, read: () => T): T {
	try {
		return read();
	} catch (error) {
		return refuse(reason, error);
	}
}
