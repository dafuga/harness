// @harness-uid u_4czze4jood
/** The hosted workspace and browser approval flow cannot be embedded by another site. */
export class HubResponsesMiddleware {
	handle(response: Response): Response {
		// Returning the upgrade intact preserves the Durable Object WebSocket.
		if (response.status === 101) return response;
		response.headers.set('X-Frame-Options', 'DENY');
		response.headers.set('Content-Security-Policy', "frame-ancestors 'none'");
		// Google Identity checks the embedding origin. Never forward the path or query.
		const html = /^text\/html(?:;|$)/i.test(response.headers.get('Content-Type') ?? '');
		response.headers.set(
			'Referrer-Policy',
			html && !response.headers.has('Location') ? 'strict-origin' : 'no-referrer'
		);
		response.headers.set('X-Content-Type-Options', 'nosniff');
		response.headers.set('Cache-Control', 'private, no-store');
		return response;
	}
}
