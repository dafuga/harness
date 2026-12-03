import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const chromePath =
	process.env.VAULT_CANARY_CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const pythonPath = process.env.VAULT_CANARY_PYTHON || '/opt/homebrew/bin/python3';
export const formPath = '/settings/personal-access-tokens/new';
export const resultPath = '/settings/personal-access-tokens';
export const dummy = 'github_pat_' + 'canary_'.repeat(10);

export const masked = `getComputedStyle(document.documentElement).opacity === '0' &&
	document.documentElement.getAttribute('aria-hidden') === 'true' &&
	getComputedStyle(document.body).visibility === 'hidden'`;

export const form = `<!doctype html><form method="post" action="${resultPath}">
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

export const currentForm = `<!doctype html><form method="post" action="${resultPath}">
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

async function debugPort(profile) {
	for (let attempt = 0; attempt < 45; attempt++) {
		const port = await readFile(join(profile, 'DevToolsActivePort'), 'utf8').catch(() => '');
		if (/^\d+\n/.test(port)) return Number.parseInt(port, 10);
		await sleep(200);
	}
	throw new Error('Canary Chrome failed to start');
}

export async function dummySink(credential) {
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

export async function startCanaryBrowser() {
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
	return {
		port: () => debugPort(profile),
		async close() {
			browser.kill();
			await stopped;
			await rm(profile, { recursive: true, force: true });
		}
	};
}
