import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { openPrivateTab } from './github_issues_browser.mjs';
import { captureGitHubToken } from './github_issues_token_capture.mjs';

const chromePath =
	process.env.VAULT_CANARY_CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const pythonPath = process.env.VAULT_CANARY_PYTHON || '/opt/homebrew/bin/python3';
const formPath = '/settings/personal-access-tokens/new';
const resultPath = '/settings/personal-access-tokens';
const dummy = 'github_pat_' + 'canary_'.repeat(10);

const masked = `getComputedStyle(document.documentElement).opacity === '0' &&
	document.documentElement.getAttribute('aria-hidden') === 'true' &&
	getComputedStyle(document.body).visibility === 'hidden'`;

const form = `<!doctype html><form method="post" action="${resultPath}">
<label>Token name <input value="buildflexity-slack-qa-github-issues"></label>
<button type="button" aria-label="Resource owner">dafuga</button>
<label><input type="radio" checked> Only select repositories</label>
<label for="expiry">Expiration</label><select id="expiry"><option>90 days</option></select>
<p>Selected 1 repository.</p><div><span aria-label="dafuga/buildflexity">buildflexity</span>
<button type="button" aria-label="Remove buildflexity"></button></div>
<button type="button">Repositories (2)</button><button type="button">Account (0)</button>
<section><h3>Issues</h3><button type="button" aria-label="Remove Issues"></button>
<button type="button">Access: Read and write</button></section>
<section><h3>Metadata</h3><button type="button">Access: Read-only</button></section>
<input id="privacy" type="hidden" name="privacy">
<button type="button" data-target="fgpat-confirmation-dialog.button"
	onclick="document.querySelector('dialog').showModal()">Generate token</button>
<dialog><button type="submit" onclick="document.querySelector('#privacy').value = String(${masked})">Generate token</button></dialog>
</form>`;

const currentForm = `<!doctype html><form method="post" action="${resultPath}">
<label>Token name * <input name="user_programmatic_access[name]" value="buildflexity-slack-qa-github-issues"></label>
<button type="button" id="resource-owner-select-panel-button">dafuga</button>
<label><input type="radio" name="install_target" value="selected" checked> Only select repositories</label>
<input type="hidden" name="target_name" value="dafuga"><input type="hidden" name="target_name" value="dafuga">
<input type="hidden" name="user_programmatic_access[default_expires_at]" value="90">
<input type="date" name="user_programmatic_access[custom_expires_at]" hidden>
<input type="hidden" name="repository_ids[]" value="695389920">
<input type="hidden" name="integration[default_permissions][issues]" value="write">
<input type="hidden" name="integration[default_permissions][metadata]" value="read">
<input type="hidden" name="integration[default_permissions][contents]" value="none">
${form.slice(form.indexOf('<input id="privacy"')).replace('name="privacy"', 'name="user_programmatic_access[description]"')}`;

test(
	'masked dummy GitHub creation goes through a private pipe and rejects scope drift',
	{ timeout: 45_000 },
	async () => {
		const profile = await mkdtemp(join(tmpdir(), 'vault-github-canary-'));
		const browser = spawn(
			chromePath,
			[
				'--headless=new',
				...(process.getuid?.() === 0 ? ['--no-sandbox'] : []),
				'--no-first-run',
				'--no-default-browser-check',
				'--disable-background-networking',
				'--remote-debugging-port=0',
				'--remote-debugging-address=127.0.0.1',
				'--proxy-server=http://127.0.0.1:9',
				`--user-data-dir=${profile}`,
				'about:blank'
			],
			{ stdio: 'ignore' }
		);
		const stopped = once(browser, 'exit');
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
				const field = resultMode === 'comment' ? `<!-- ${dummy} -->` : `<output>${dummy}</output>`;
				const ambiguous = resultMode === 'ambiguous' ? `<output>${second}</output>` : '';
				return response.end(`<!doctype html>${field}${ambiguous}
					<script>fetch('/result-rendered')</script>`);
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
			const port = await debugPort(profile);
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
			assert.deepEqual(resultRequests, ['result', 'result', 'result']);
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
			assert.deepEqual(seen, Array(5).fill('true'));
		} finally {
			server.close();
			browser.kill();
			await stopped;
			await rm(profile, { recursive: true, force: true });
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

async function debugPort(profile) {
	for (let attempt = 0; attempt < 45; attempt++) {
		const port = await readFile(join(profile, 'DevToolsActivePort'), 'utf8').catch(() => '');
		if (/^\d+\n/.test(port)) return Number.parseInt(port, 10);
		await sleep(200);
	}
	throw new Error('Canary Chrome failed to start');
}

async function dummySink(credential) {
	const script = `import sys
import github_issues_token_store as sink

def verify(received):
    return 200 if received == b'github_pat_' + b'canary_' * 10 else 401

sink.github_status = verify
sink.store_token = lambda received: None
sys.exit(sink.deliver(sys.stdin.buffer, print))`;
	const child = spawn(pythonPath, ['-B', '-c', script], {
		cwd: fileURLToPath(new URL('.', import.meta.url)),
		stdio: ['pipe', 'pipe', 'ignore']
	});
	const done = once(child, 'exit');
	child.stdin.end(credential);
	let output = '';
	for await (const chunk of child.stdout) output += chunk;
	const [code] = await done;
	return code === 0 ? output.trim() : 'canary sink failed';
}
