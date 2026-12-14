import { createServer, type Server } from 'node:http';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { verifySampleInteractions } from '../packages/hub/scripts/verify-sample-interactions';

let goodServer: Server;
let badServer: Server;
let goodUrl = '';
let badUrl = '';

function serveMockPreview(leakPostOnAnswer: boolean): Promise<{ server: Server; url: string }> {
	return new Promise((resolve) => {
		const server = createServer((req, res) => {
			if (req.method === 'POST') {
				res.writeHead(200, { 'content-type': 'application/json' });
				res.end('{"ok":true}');
				return;
			}
			const path = req.url ?? '/';
			res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
			if (path.startsWith('/preview/needs-you/ask-1')) {
				res.end(`<!doctype html><html><body>
					<main>
						<h1>Deploy v12?</h1>
						<button role="radio" aria-checked="false" onclick="this.setAttribute('aria-checked','true');document.getElementById('pg-submit-answer').disabled=false">Approve</button>
						<button id="pg-submit-answer" disabled onclick="document.getElementById('confirm').style.display='inline-block'">Submit answer</button>
						<button id="confirm" style="display:none" onclick="${
							leakPostOnAnswer
								? "fetch('/api/asks/ask-1',{method:'POST',body:'{}'})"
								: "document.getElementById('status').textContent='Sample mode: nothing sent.'"
						}">Confirm</button>
						<p id="status"></p>
					</main>
				</body></html>`);
				return;
			}
			if (path.startsWith('/preview/needs-you')) {
				res.end(`<!doctype html><html><body>
					<main><h1>Needs you</h1><a href="/preview/needs-you/ask-1" data-part="AskCard">Deploy v12?</a></main>
				</body></html>`);
				return;
			}
			res.end(`<!doctype html><html><body>
				<header>
					<button onclick="document.getElementById('chief').style.display='block'">Chief of Staff</button>
					<button class="trigger" onclick="document.getElementById('fb').style.display='block'">Feedback</button>
				</header>
				<section id="chief" style="display:none">
					<p>Sample mode: Preview only — nothing sent.</p>
					<textarea></textarea>
					<button disabled>Send</button>
				</section>
				<section id="fb" style="display:none">
					<p>Sample mode: Preview only — nothing will be sent.</p>
					<textarea id="feedback-note"></textarea>
					<button class="btn-send" disabled>Send feedback</button>
				</section>
			</body></html>`);
		});
		server.listen(0, '127.0.0.1', () => {
			const addr = server.address();
			const port = typeof addr === 'object' && addr ? addr.port : 0;
			resolve({ server, url: `http://127.0.0.1:${port}` });
		});
	});
}

beforeAll(async () => {
	const g = await serveMockPreview(false);
	goodServer = g.server;
	goodUrl = g.url;
	const b = await serveMockPreview(true);
	badServer = b.server;
	badUrl = b.url;
});

afterAll(async () => {
	await new Promise<void>((r) => goodServer?.close(() => r()));
	await new Promise<void>((r) => badServer?.close(() => r()));
});

test('verifySampleInteractions passes on clean Sample-mode preview (0 writes) and fails if any flow leaks a POST', async () => {
	const good = await verifySampleInteractions(goodUrl);
	expect(good.ok).toBe(true);
	expect(good.totalWriteRequests).toBe(0);
	expect(good.flows.map((f) => `${f.flow}:${f.ok}`)).toEqual([
		'needs-you-answer:true',
		'chief-chat:true',
		'feedback:true'
	]);

	const bad = await verifySampleInteractions(badUrl);
	expect(bad.ok).toBe(false);
	expect(bad.totalWriteRequests).toBe(1);
	expect(bad.flows.find((f) => f.flow === 'needs-you-answer')?.ok).toBe(false);
}, 30_000);
