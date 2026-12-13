// adapter.projectdetailfactory-open-app (adapter): Handle onOpenApp only when an authorized app destination is supplied; stay disabled otherwise.
function codedError(message: string, code: string): Error {
	return Object.assign(new Error(message), { code });
}

export async function executeOpenApp(
	input: Record<string, unknown>
): Promise<Record<string, unknown>> {
	if (input.onOpenApp === undefined) {
		throw codedError('onOpenApp is required', 'INVALID_INPUT');
	}
	if (
		input.available !== true ||
		typeof input.appDestination !== 'string' ||
		!input.appDestination.trim()
	) {
		throw codedError('app destination is unavailable', 'DESTINATION_UNAVAILABLE');
	}
	const destination = input.appDestination.trim();
	if (typeof input.onOpenApp === 'function') {
		(input.onOpenApp as (target: string) => void)(destination);
	}
	return { opened: true, destination };
}
