import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { openPrivateTab } from './github_issues_browser.mjs';
import { captureGitHubToken } from './github_issues_token_capture.mjs';

import {
	currentForm,
	dummy,
	dummySink,
	form,
	formPath,
	masked,
	resultPath,
	startCanaryBrowser
} from './github_issues_token_capture.fixture.mjs';

test(
	'masked dummy GitHub creation goes through a private pipe and rejects scope drift',
	{ timeout: 45_000 },
	async () => {
		const browser = await startCanaryBrowser();
		const seen = [];
		const resultRequests = [];
		let resultMode = 'success';
		let html = form.replace(' value="buildflexity-slack-qa-github-issues"', '');
		const server = createServer(async (request, response) => {
			response.setHeader('Content-Type', 'text/html');
			if (request.method === 'GET' && request.url === formPath) return response.end(html);
			if (request.method === 'GET' && request.url?.startsWith(resultPath + '/12345')) {
				resultRequests.push('result');
				const second = 'github_pat_' + 'different_'.repeat(8);
				const fields = {
					comment: `<!-- ${dummy} -->`,
					conflicting: `<output class="new-token-value" value="${second}">${dummy}</output>`,
					unrelated: `<output>${dummy}</output><clipboard-copy value="${dummy}"></clipboard-copy>`
				};
				const field = fields[resultMode] ?? `<output class="new-token-value">${dummy}</output>`;
				const ambiguous =
					resultMode === 'ambiguous' ? `<code id="new-oauth-token">${second}</code>` : '';
				return response.end(`<!doctype html>${field}${ambiguous}
					<img src="/result-rendered"><script>fetch('/result-rendered')</script>`);
			}
			if (request.method === 'GET' && request.url === '/result-rendered') {
				resultRequests.push('rendered');
				return response.end('');
			}
			if (request.method === 'POST' && request.url === '/unexpected-issuance') {
				resultRequests.push('unexpected submission');
				return response.writeHead(400).end();
			}
			if (request.method === 'POST' && request.url === resultPath) {
				let body = '';
				for await (const chunk of request) body += chunk;
				const fields = new URLSearchParams(body);
				seen.push(fields.get('privacy') ?? fields.get('user_programmatic_access[description]'));
				if (fields.has('user_programmatic_access[name]')) {
					const query = resultMode === 'unsafe-redirect' ? '?credential=' + dummy : '';
					return response.writeHead(303, { Location: resultPath + '/12345' + query }).end();
				}
				await sleep(1_000);
				return response.end(`<!doctype html><code id="new-oauth-token">${dummy}</code>
				<script>
					window.maskedAtResult = Boolean(${masked});
					document.documentElement.removeAttribute('style');
					document.documentElement.removeAttribute('aria-hidden');
					document.adoptedStyleSheets = [];
					queueMicrotask(() => { window.restoredMask = Boolean(${masked}); });
				</script>`);
			}
			response.writeHead(404).end();
		});
		try {
			server.listen(0, '127.0.0.1');
			await once(server, 'listening');
			const origin = `http://127.0.0.1:${server.address().port}`;
			const port = await browser.port();
			const maskedTransfer = (requireCurrentForm) =>
				withTab(port, async (tab) => {
					const outcome = await captureGitHubToken(
						tab,
						origin,
						async (credential) => {
							const { result } = await tab.send('Runtime.evaluate', {
								expression: 'window.maskedAtResult === true && window.restoredMask === true',
								returnByValue: true
							});
							const receipt = await dummySink(credential);
							return (requireCurrentForm || result.value === true) &&
								receipt === 'stored; GitHub API HTTP 200'
								? 'dummy stored'
								: 'dummy failed';
						},
						{ prepare: true, requireCurrentForm }
					);

					return outcome;
				});
			assert.equal(await maskedTransfer(false), 'dummy stored');
			assert.deepEqual(seen, ['true']);

			for (const [before, after] of [
				['Selected 1 repository.', 'Selected 2 repositories.'],
				['dafuga/buildflexity', 'another/buildflexity'],
				['>dafuga</button>', '>another</button>'],
				['>90 days<', '>180 days<'],
				['Access: Read and write', 'Access: Read-only'],
				['Access: Read-only</button></section>', 'Access: Read and write</button></section>'],
				['<h3>Issues</h3>', '<h3>Contents</h3>']
			]) {
				html = form.replace(before, after);
				assert.notEqual(html, form);
				assert.equal(
					await withTab(port, (tab) =>
						captureGitHubToken(tab, origin, async () => 'unexpected credential')
					),
					'scope unconfirmed'
				);
			}

			html = currentForm;
			const checkCurrent = () =>
				withTab(port, (tab) =>
					captureGitHubToken(tab, origin, async () => 'unexpected credential', {
						dryRun: true,
						requireCurrentForm: true
					})
				);
			assert.equal(
				await checkCurrent(),
				'scope verified; no submission',
				'current GitHub POST form scope'
			);
			assert.equal(await maskedTransfer(true), 'dummy stored', 'redirected private result');
			assert.deepEqual(resultRequests, ['result'], 'provider result never executes in Chrome');
			const unconfirmed = 'credential capture unconfirmed; check provider state before retrying';
			resultMode = 'unsafe-redirect';
			assert.equal(
				await maskedTransfer(true),
				unconfirmed,
				'rejects a credential-bearing redirect'
			);
			assert.deepEqual(resultRequests, ['result'], 'unsafe redirect never reaches the server');
			resultMode = 'ambiguous';
			assert.equal(await maskedTransfer(true), unconfirmed, 'rejects multiple distinct candidates');
			assert.deepEqual(resultRequests, ['result', 'result'], 'ambiguous response never executes');
			resultMode = 'comment';
			assert.equal(await maskedTransfer(true), unconfirmed, 'ignores token-shaped comments');
			assert.deepEqual(resultRequests, ['result', 'result', 'result']);
			resultMode = 'unrelated';
			assert.equal(
				await maskedTransfer(true),
				unconfirmed,
				'ignores unrelated output and copy widgets'
			);
			assert.deepEqual(resultRequests, ['result', 'result', 'result', 'result']);
			resultMode = 'conflicting';
			assert.equal(
				await maskedTransfer(true),
				unconfirmed,
				'rejects conflicting values in one field'
			);
			for (const change of [
				"this.form.elements['repository_ids[]'].value = '1'",
				"this.form.action = '/unexpected-issuance'"
			]) {
				html = currentForm.replace(
					"onclick=\"document.querySelector('#privacy')",
					`onclick="${change}; document.querySelector('#privacy')`
				);
				assert.equal(await maskedTransfer(true), unconfirmed, 'rejects changes during submission');
			}
			assert.deepEqual(resultRequests, Array(5).fill('result'));
			html = form;
			assert.equal(await checkCurrent(), 'scope unconfirmed');
			for (const [before, after] of [
				['695389920', '695389921'],
				['value="90"', 'value="180"'],
				['value="write"', 'value="read"'],
				['value="read"', 'value="write"'],
				[
					'</form>',
					'<input name="integration[default_permissions][contents]" value="read"></form>'
				],
				['</form>', '<input name="integration[permissions][contents]" value="write"></form>'],
				['</form>', '<input name="repository_ids[]" value="1"></form>']
			]) {
				html = currentForm.replace(before, after);
				assert.equal(await checkCurrent(), 'scope unconfirmed');
			}

			html = currentForm.replace(
				'<button type="submit"',
				'<button type="submit" name="repository_ids[]" value="1"'
			);
			assert.equal(
				await withTab(port, (tab) =>
					captureGitHubToken(tab, origin, async () => 'unexpected credential')
				),
				'confirmation unavailable; check provider state before retrying'
			);
			assert.deepEqual(seen, Array(7).fill('true'));
		} finally {
			server.close();
			await browser.close();
		}
	}
);

async function withTab(port, operation) {
	const tab = await openPrivateTab(port);
	try {
		return await operation(tab);
	} finally {
		assert.equal(await tab.close(), true);
	}
}
