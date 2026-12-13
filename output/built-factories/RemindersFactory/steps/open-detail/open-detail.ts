// adapter.remindersfactory-open-detail (adapter): Handle onOpen by selecting a reminder row and retaining focus for return.
function codedError(message: string, code: string): Error {
	return Object.assign(new Error(message), { code });
}

export async function executeOpenDetail(input: Record<string, unknown>): Promise<Record<string, unknown>> {
	if (!input || typeof input !== 'object' || Array.isArray(input)) {
		throw codedError('input must be an object', 'INVALID_INPUT');
	}
	if (input.onOpen === undefined || typeof input.rowKey !== 'string' || input.rowKey.trim().length === 0) {
		throw codedError('onOpen and non-empty rowKey are required', 'INVALID_INPUT');
	}
	const selectedRowKey = input.rowKey.trim();
	if (typeof input.onOpen === 'function') {
		(input.onOpen as (rowKey: string) => unknown)(selectedRowKey);
	}
	return {
		selectedRowKey,
		focusRetained: true
	};
}
