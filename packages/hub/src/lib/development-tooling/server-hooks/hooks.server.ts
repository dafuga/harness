// @harness-uid u_ennjoyfyx2
import type { Handle, RequestEvent } from '@sveltejs/kit';
import { HubResponsesMiddleware } from './HubResponsesMiddleware';
import { rewritePreviewHtmlHrefs } from '../../../utils/previewHrefRewrite';

const previewOrigin = 'https://hub-fmpprv.dafuga-harness.pages.dev';

export const handle: Handle = async ({
	event,
	resolve
}: {
	event: RequestEvent;
	resolve: Parameters<Handle>[0]['resolve'];
}) => {
	const bindings = event.platform?.env;
	// Pin the trusted request URL, never Origin or a forwarded host. The browser
	// still has to send the exact matching Origin on every unsafe request.
	if (
		bindings?.HARNESS_ENVIRONMENT === 'staging' &&
		bindings.HARNESS_PUBLIC_ORIGIN?.startsWith('https://') &&
		new URL(event.request.url).origin === previewOrigin
	) {
		event.platform = {
			...event.platform,
			env: { ...bindings, HARNESS_PUBLIC_ORIGIN: previewOrigin }
		};
	}
	const isPreviewPath =
		event.url.pathname === '/preview' || event.url.pathname.startsWith('/preview/');
	const response = isPreviewPath
		? await resolve(event, {
				transformPageChunk: ({ html }) => rewritePreviewHtmlHrefs(html, '/preview')
			})
		: await resolve(event);
	return new HubResponsesMiddleware().handle(response);
};
