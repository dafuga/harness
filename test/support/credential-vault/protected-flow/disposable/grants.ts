import { serveCloudGrant as POST } from '../../../../../packages/hub/src/lib/factories/serveCloudGrant';

export default {
	async fetch(
		request: Request,
		env: NonNullable<Parameters<typeof POST>[0]['platform']>['env'] & { END: string }
	) {
		const match = new URL(request.url).pathname.match(
			/^\/api\/cloud-grants\/(request|status|list|approve|revoke)$/
		);
		if (!match || request.method !== 'POST' || !(Date.now() < Number(env.END)))
			return Response.json({ error: 'unavailable' }, { status: 404 });
		return POST({
			request,
			platform: { env },
			params: { action: match[1] }
		});
	}
};
