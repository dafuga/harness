export async function executeCloseDetail(input: Record<string, unknown>): Promise<Record<string, unknown>> {
	if (
		!input ||
		typeof input !== 'object' ||
		Array.isArray(input) ||
		input.onBack === undefined ||
		typeof input.selectedBoard !== 'string' ||
		!input.selectedBoard.trim()
	) {
		throw Object.assign(new Error('invalid close-detail input'), { code: 'INVALID_INPUT' });
	}
	if (typeof input.onBack === 'function') {
		(input.onBack as () => void)();
	}
	return {
		selectedItemId: null,
		returnBoard: input.selectedBoard.trim()
	};
}
