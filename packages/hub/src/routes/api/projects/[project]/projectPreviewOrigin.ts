/** Called only after session resolution. Browser writes always require the Hub origin. */
export function nativePreviewGrant(request: Request, session: { kind: string; resource?: string }) {
	const headers = request.headers;
	return (
		session.kind === 'native' &&
		session.resource === 'projects' &&
		!headers.has('origin') &&
		!headers.has('cookie') &&
		/^Bearer [^\s,]+$/i.test(headers.get('authorization') ?? '')
	);
}
