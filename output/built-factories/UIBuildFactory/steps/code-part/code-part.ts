function codeFromReply(reply: unknown): string {
	const invalid = (code = 'INVALID_BUILD_REQUEST'): never => {
		throw Object.assign(new Error('Coding refused or empty'), { code });
	};
	if (!reply || typeof reply !== 'object' || Array.isArray(reply)) return invalid();
	const result = reply as Record<string, unknown>;
	if (result.refused === true || result.ok === false) {
		return invalid(result.error === 'BUDGET_CAP_EXCEEDED' ? result.error : undefined);
	}
	for (const candidate of [result, result.output, result.outputs, result.result]) {
		if (!candidate || typeof candidate !== 'object' || !('ui-part-code' in candidate)) continue;
		const value = candidate['ui-part-code'];
		if (typeof value !== 'string' || !value.trim()) return invalid();
		if (/^\s*REFUSED\b/i.test(value)) {
			return invalid(value.includes('BUDGET_CAP_EXCEEDED') ? 'BUDGET_CAP_EXCEEDED' : undefined);
		}
		return value;
	}
	return invalid(typeof result.error === 'string' ? result.error : undefined);
}

export async function executeCodePart(
	input: Record<string, unknown>,
	deps: {
		tools: Record<string, (input: Record<string, unknown>) => Promise<Record<string, unknown>>>;
		model: (request: {
			prompt: string;
			facts: Record<string, unknown>;
		}) => Promise<Record<string, unknown>>;
	}
): Promise<Record<string, unknown>> {
	if (!input || typeof input !== 'object' || Array.isArray(input)) {
		const error = new Error('INVALID_BUILD_REQUEST') as Error & { code: string };
		error.code = 'INVALID_BUILD_REQUEST';
		throw error;
	}
	const waveWork = input['wave-work'];
	const preparedTargets = input['prepared-targets'];
	const judgeRows = input['judge-rows'];
	const feedback = input['design-match-feedback'];
	if (
		!waveWork ||
		typeof waveWork !== 'object' ||
		Array.isArray(waveWork) ||
		!Array.isArray(preparedTargets) ||
		!Array.isArray(judgeRows)
	) {
		const error = new Error('INVALID_BUILD_REQUEST') as Error & { code: string };
		error.code = 'INVALID_BUILD_REQUEST';
		throw error;
	}
	const hasFeedback = typeof feedback === 'string' && feedback.trim().length > 0;
	const reply = await deps.model({
		prompt:
			'Code one UI part for the UI build factory after reserving spend for the part. Use the wave-work, prepared-targets, and judge-rows facts to code the next queued UI part for the prepared target and return the ui-part-code output.' +
			(hasFeedback
				? ' A previous attempt scored below the design-match target against the approved prototype crops; use the design-match-feedback fact to fix the listed crops.'
				: ''),
		facts: {
			'wave-work': waveWork,
			'prepared-targets': preparedTargets,
			'judge-rows': judgeRows,
			...(hasFeedback ? { 'design-match-feedback': feedback } : {})
		}
	});
	return { 'ui-part-code': codeFromReply(reply) };
}
