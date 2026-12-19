import { POST } from '../../../../../packages/hub/src/routes/api/cloud-grants/[action]/+server';

export default {
	async fetch(request: Request, env: { END: string }) {
		const match = new URL(request.url).pathname.match(
			/^\/api\/cloud-grants\/(request|status|list|approve|revoke)$/
		);
		if (!match || request.method !== 'POST' || !(Date.now() < Number(env.END)))
			return Response.json({ error: 'unavailable' }, { status: 404 });
		return POST({
			request,
			platform: { env },
			params: { action: match[1] }
		} as unknown as Parameters<typeof POST>[0]);
	}
};
