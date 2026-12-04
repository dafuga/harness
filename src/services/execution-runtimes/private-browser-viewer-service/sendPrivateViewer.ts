// @harness-uid u_la3sco43bv
import { randomBytes } from 'node:crypto';
import type { ServerResponse } from 'node:http';

/** Render only the private screen and the completion action, with no navigation or recording API. */
export function sendPrivateViewer(response: ServerResponse, id: string): void {
	const nonce = randomBytes(18).toString('base64');
	response.writeHead(200, {
		'cache-control': 'no-store',
		'content-type': 'text/html; charset=utf-8',
		'referrer-policy': 'no-referrer',
		'x-content-type-options': 'nosniff',
		'x-frame-options': 'DENY',
		'content-security-policy': `default-src 'none'; connect-src 'self'; frame-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'`
	});
	response.end(`<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Private browser</title>
<style nonce="${nonce}">
:root { color-scheme: light dark; font-family: system-ui, sans-serif }
body { margin: 0; height: 100dvh; display: grid; grid-template-rows: auto minmax(0, 1fr) }
header { display: flex; align-items: center; gap: 12px; padding: 12px 16px }
button { font: inherit; padding-inline: 16px; min-height: 44px }
iframe { width: 100%; height: 100%; border: 0 }
</style>
<header><button type="button">Done</button><span role="status"></span></header>
<iframe title="Private browser" src="/vnc.html?autoconnect=true&amp;resize=scale&amp;path=private/${id}/screen"></iframe>
<script nonce="${nonce}">
const done = document.querySelector('button');
const status = document.querySelector('[role=status]');
done.addEventListener('click', async () => {
	done.disabled = true;
	document.querySelector('iframe')?.remove();
	status.textContent = 'Checking the result…';
	try {
		const response = await fetch('/private/${id}/done', { method: 'POST' });
		if (response.status !== 204) throw new Error();
		status.textContent = 'Finished. You can close this page.';
	} catch {
		status.textContent = 'The result could not be verified. Check Tracker for the request status.';
	}
});
</script></html>`);
}
