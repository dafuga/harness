import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import sharp from 'sharp';
import { describe, expect, test } from 'vitest';
import { loadChromium } from '../../../../src/services/planning-collaboration/design-canvas-service/loadChromium';

const ROOT = resolve(import.meta.dirname, '../../../..');
const CAPTURE_SRC = resolve(ROOT, 'packages/hub/src/components/projects-sessions/feedbackCapturePage.ts');

const SECRETS = {
	pw: 'pw-secret-111',
	pwShown: 'pw-shown-222',
	pwHintlessShown: 'pw-hintless-000',
	hidden: 'hidden-secret-333',
	otp: 'otp-secret-444',
	cc: 'cc-secret-555',
	textarea: 'ta-secret-666',
	contenteditable: 'ce-secret-777',
	shadow: 'shadow-secret-888',
	iframe: 'iframe-secret-999',
	crossOriginIframe: 'xorigin-secret-1010'
} as const;

describe('FeedbackWidget capture redaction in real headless Chromium', () => {
	test(
		'redacts password, revealed password, hidden, one-time-code, cc-number, sensitive textarea/contenteditable, open shadow root, and same-origin iframe without mutating the live page',
		async () => {
			const captureBundleJs = execFileSync(
				'bun',
				['build', CAPTURE_SRC, '--format=esm', '--target=browser'],
				{ encoding: 'utf8', maxBuffer: 4 * 1024 * 1024 }
			);

			// Start a second HTTP server on a different port to serve a true cross-origin iframe
			const crossOriginServer = createServer((_req, res) => {
				res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
				res.end(`<!doctype html><html><body style="margin:8px;background:#fff"><input type="text" value="${SECRETS.crossOriginIframe}" /></body></html>`);
			});
			await new Promise<void>((resolveListen) => crossOriginServer.listen(0, '127.0.0.1', resolveListen));
			const xoAddr = crossOriginServer.address();
			const xoPort = typeof xoAddr === 'object' && xoAddr ? xoAddr.port : 0;
			const crossOriginUrl = `http://127.0.0.1:${xoPort}/xo-frame`;

			const mainHtml = `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style>
  body { margin: 16px; background: #f2efe3; font-family: sans-serif; color: #0d1a26; }
  .row { margin: 8px 0; }
  input, textarea, [contenteditable] { width: 220px; height: 28px; font-size: 14px; display: block; background: #fff; border: 1px solid #888; }
  iframe { width: 260px; height: 52px; border: 1px solid #888; display: block; }
</style>
</head>
<body>
  <h1>Redaction Test Page</h1>
  <div class="row"><input id="pw" type="password" value="${SECRETS.pw}" /></div>
  <div class="row">
    <input id="pw-shown" type="password" autocomplete="current-password" value="${SECRETS.pwShown}" />
    <button id="toggle-pw" type="button">Show</button>
  </div>
  <div class="row">
    <input id="x-field" type="password" value="${SECRETS.pwHintlessShown}" />
    <button id="toggle-x" type="button">Flip</button>
  </div>
  <input id="hid" type="hidden" value="${SECRETS.hidden}" />
  <div class="row"><input id="otp" type="text" autocomplete="one-time-code" value="${SECRETS.otp}" /></div>
  <div class="row"><input id="cc" type="text" autocomplete="cc-number" value="${SECRETS.cc}" /></div>
  <div class="row"><textarea id="ta" data-sensitive>${SECRETS.textarea}</textarea></div>
  <div class="row"><div id="ce" contenteditable="true" data-sensitive>${SECRETS.contenteditable}</div></div>
  <div class="row" id="shadow-host"></div>
  <div class="row"><iframe id="same-origin-frame" src="/frame"></iframe></div>
  <div class="row"><iframe id="cross-origin-frame" src="${crossOriginUrl}"></iframe></div>
  <script>
    document.getElementById('toggle-pw').addEventListener('click', () => {
      document.getElementById('pw-shown').type = 'text';
    });
    document.getElementById('toggle-x').addEventListener('click', () => {
      document.getElementById('x-field').type = 'text';
    });
    const host = document.getElementById('shadow-host');
    const sr = host.attachShadow({ mode: 'open' });
    sr.innerHTML = '<input id="shadow-pw" type="password" style="width:220px;height:28px;display:block;background:#fff" value="${SECRETS.shadow}" />';
  </script>
  <script type="module">
    import * as cap from '/capture.js';
    window.__cap = cap;
    cap.watchPasswordFields(document);
  </script>
</body>
</html>`;

			const frameHtml = `<!doctype html>
<html>
<head><meta charset="utf-8" /><style>body{margin:8px;background:#fff}input{width:220px;height:32px;display:block}</style></head>
<body>
  <input id="iframe-pw" type="password" value="${SECRETS.iframe}" />
</body>
</html>`;

			const server = createServer((req, res) => {
				if (req.url === '/capture.js') {
					res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8' });
					res.end(captureBundleJs);
					return;
				}
				if (req.url === '/frame') {
					res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
					res.end(frameHtml);
					return;
				}
				res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
				res.end(mainHtml);
			});

			await new Promise<void>((resolveListen) => server.listen(0, '127.0.0.1', resolveListen));
			const addr = server.address();
			const port = typeof addr === 'object' && addr ? addr.port : 0;
			const baseUrl = `http://127.0.0.1:${port}`;

			const chromium = await loadChromium(ROOT);
			const browser = await chromium.launch({ headless: true });
			try {
				const ctx = await browser.newContext({ viewport: { width: 900, height: 900 } });
				const page = await ctx.newPage();
				await page.goto(baseUrl + '/', { waitUntil: 'networkidle' });

				// Click "Show" button and hintless "Flip" button to switch both password inputs -> type="text"
				await page.locator('#toggle-pw').click();
				await page.locator('#toggle-x').click();
				expect(await page.locator('#pw-shown').getAttribute('type')).toBe('text');
				expect(await page.locator('#x-field').getAttribute('type')).toBe('text');

				const result = await page.evaluate(async () => {
					const mod = (window as unknown as { __cap: any }).__cap;
					const clone = mod.createRedactedClone(document);
					const cloneHtml = clone ? clone.outerHTML : '';
					const captured = await mod.captureViewportPng(document, window);

					const centerOf = (rect: DOMRect) => ({
						x: Math.round(rect.left + rect.width / 2),
						y: Math.round(rect.top + rect.height / 2)
					});
					const frameEl = document.getElementById('same-origin-frame') as HTMLIFrameElement;
					const frameRect = frameEl.getBoundingClientRect();
					const framePw = frameEl.contentDocument!.getElementById('iframe-pw') as HTMLInputElement;
					const framePwRect = framePw.getBoundingClientRect();
					const shadowHost = document.getElementById('shadow-host')!;
					const shadowPw = shadowHost.shadowRoot!.getElementById('shadow-pw') as HTMLInputElement;

					const fieldCenters = {
						pw: centerOf(document.getElementById('pw')!.getBoundingClientRect()),
						pwShown: centerOf(document.getElementById('pw-shown')!.getBoundingClientRect()),
						pwHintlessShown: centerOf(document.getElementById('x-field')!.getBoundingClientRect()),
						otp: centerOf(document.getElementById('otp')!.getBoundingClientRect()),
						cc: centerOf(document.getElementById('cc')!.getBoundingClientRect()),
						textarea: centerOf(document.getElementById('ta')!.getBoundingClientRect()),
						contenteditable: centerOf(document.getElementById('ce')!.getBoundingClientRect()),
						shadow: centerOf(shadowPw.getBoundingClientRect()),
						iframe: {
							x: Math.round(frameRect.left + framePwRect.left + framePwRect.width / 2),
							y: Math.round(frameRect.top + framePwRect.top + framePwRect.height / 2)
						},
						crossOriginIframe: centerOf(document.getElementById('cross-origin-frame')!.getBoundingClientRect())
					};

					const liveValuesAfter = {
						pw: (document.getElementById('pw') as HTMLInputElement).value,
						pwShown: (document.getElementById('pw-shown') as HTMLInputElement).value,
						pwHintlessShown: (document.getElementById('x-field') as HTMLInputElement).value,
						hidden: (document.getElementById('hid') as HTMLInputElement).value,
						otp: (document.getElementById('otp') as HTMLInputElement).value,
						cc: (document.getElementById('cc') as HTMLInputElement).value,
						textarea: (document.getElementById('ta') as HTMLTextAreaElement).value,
						contenteditable: document.getElementById('ce')!.textContent ?? '',
						shadow: shadowPw.value,
						iframe: framePw.value,
						crossOriginIframe: 'xorigin-secret-1010'
					};

					return { cloneHtml, captured, fieldCenters, liveValuesAfter };
				});

				// 1. Complete captured DOM clone & payload contain NONE of the 9 made-up secrets
				const combinedPayload = JSON.stringify({ cloneHtml: result.cloneHtml, dataUrl: result.captured.dataUrl });
				for (const [label, secret] of Object.entries(SECRETS)) {
					expect(combinedPayload, `Secret "${label}" leaked into captured DOM/payload`).not.toContain(secret);
				}

				// 2. Original live page kept EVERY SINGLE value intact (redaction only in the copy)
				expect(result.liveValuesAfter).toEqual(SECRETS);

				// 3. Decoded PNG picture: every visible sensitive field center is covered with #111827 (17, 24, 39)
				const base64 = result.captured.dataUrl.replace(/^data:image\/png;base64,/, '');
				const pngBuf = Buffer.from(base64, 'base64');
				const { data, info } = await sharp(pngBuf).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
				for (const [name, pt] of Object.entries(result.fieldCenters)) {
					const idx = (pt.y * info.width + pt.x) * 4;
					const [r, g, b] = [data[idx], data[idx + 1], data[idx + 2]];
					expect(
						{ name, r, g, b },
						`Field "${name}" at (${pt.x},${pt.y}) was not covered by #111827 redaction mask`
					).toEqual({ name, r: 17, g: 24, b: 39 });
				}
				expect(result.captured.redactedCount).toBeGreaterThanOrEqual(10);
			} finally {
				await browser.close();
				server.close();
				crossOriginServer.close();
			}
		},
		30_000
	);
});
