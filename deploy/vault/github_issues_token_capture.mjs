import { spawn, spawnSync } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { installPrivacyMask, openPrivateTab } from './github_issues_browser.mjs';
import { currentGitHubFieldsMatch, githubTokenPage } from './github_issues_token_dom.mjs';
import { prepareGitHubToken } from './github_issues_token_prepare.mjs';
import { prepareCurrentGitHubForm } from './github_issues_token_prepare_current.mjs';
import { armGitHubResult } from './github_issues_token_result.mjs';

const formPath = '/settings/personal-access-tokens/new';
const resultPath = '/settings/personal-access-tokens';
const github = 'https://github.com';
const destination = 'buildflexity-slack-qa-github-issues-token';
const project = 'buildflexity-app';
const projectNumber = '554715350731';

export async function captureGitHubToken(tab, origin, consume, options) {
	let status = 'preflight failed';
	try {
		await tab.send('Page.enable', {});
		await tab.send('Emulation.setFocusEmulationEnabled', { enabled: true });
		await tab.send('Page.addScriptToEvaluateOnNewDocument', {
			source: `(${installPrivacyMask})()`,
			worldName: 'HarnessVaultMask'
		});
		await tab.send('Page.navigate', { url: origin + formPath });
		const expires = expirationDate();
		const scope = { origin, expires, requireCurrentForm: options?.requireCurrentForm === true };
		if (options?.prepare) {
			status = 'form preparation unconfirmed';
			const prepared = await waitFor(
				() =>
					evaluate(
						tab,
						prepareGitHubToken,
						[origin, formPath, expires, scope.requireCurrentForm],
						prepareCurrentGitHubForm
					),
				45
			);
			if (prepared !== 'form prepared') return status;
		}
		status = 'scope unconfirmed';
		const ready = await waitFor(() => run(tab, 'scope', formPath, scope), 20);
		if (ready !== 'scope verified') return status;
		if (options?.dryRun) return 'scope verified; no submission';
		if ((await run(tab, 'open', formPath, scope)) !== 'dialog requested') return status;
		status = 'confirmation unavailable; check provider state before retrying';
		const readyToSubmit = await waitFor(() => run(tab, 'confirm', formPath, scope), 20);
		if (readyToSubmit !== 'confirmation verified') return status;
		const result = scope.requireCurrentForm ? await armGitHubResult(tab, origin, consume) : null;
		// A lost CDP response can leave issuance uncertain. Never retry this call.
		const submitted = await run(tab, 'submit', formPath, scope);
		if (submitted !== 'submission attempted') return status;
		status = 'credential capture unconfirmed; check provider state before retrying';
		if (result) return (await result()) || status;
		const credential = await waitFor(() => run(tab, 'capture', resultPath, scope), 50);
		if (credential) return await consume(credential);
		return status;
	} catch {
		return status;
	}
}

function run(tab, stage, path, scope) {
	return evaluate(
		tab,
		githubTokenPage,
		[stage, path, scope.origin, scope.expires, scope.requireCurrentForm],
		currentGitHubFieldsMatch
	);
}

async function evaluate(tab, action, args, callback) {
	const { result } = await tab.send('Runtime.evaluate', {
		expression: `(${action})(...${JSON.stringify(args)}${callback ? `, (${callback})` : ''})`,
		returnByValue: true
	});
	return result?.value;
}

function expirationDate() {
	const expires = new Date();
	expires.setDate(expires.getDate() + 90);
	const parts = [expires.getFullYear(), expires.getMonth() + 1, expires.getDate()];
	return parts.map((part) => String(part).padStart(2, '0')).join('-');
}

async function waitFor(attempt, tries) {
	for (let index = 0; index < tries; index++) {
		const result = await attempt();
		if (result) return result;
		await sleep(300);
	}
}

function store(credential) {
	return new Promise((resolve) => {
		const sink = fileURLToPath(new URL('./github_issues_token_store.py', import.meta.url));
		const writer = spawn('/opt/homebrew/bin/python3', ['-B', sink, '--from-reviewed-pipe'], {
			stdio: ['pipe', 'pipe', 'ignore'],
			env: { HOME: process.env.HOME, PATH: '/opt/homebrew/bin:/usr/bin:/bin' }
		});
		const failed = 'storage unconfirmed; check provider and Secret Manager state before retrying';
		const allowed = /^GitHub API HTTP [1-5][0-9]{2}$/;
		let output = '';
		writer.stdout.on('data', (data) => {
			if (output.length < 256) output += data.toString().slice(0, 256);
		});
		writer.on('error', () => resolve(failed));
		writer.on('close', (code) => {
			const line = output.trim();
			if (code === 0 && line === 'stored; GitHub API HTTP 200') resolve(line);
			else resolve(allowed.test(line) ? line : failed);
		});
		writer.stdin.on('error', () => resolve(failed));
		const bytes = Buffer.from(credential, 'ascii');
		writer.stdin.end(bytes, () => bytes.fill(0));
	});
}

function destinationIsEmpty() {
	const invoke = (args) =>
		spawnSync('/opt/homebrew/bin/gcloud', [...args, `--project=${project}`, '--quiet'], {
			encoding: 'utf8',
			stdio: ['ignore', 'pipe', 'ignore'],
			timeout: 10_000,
			env: {
				HOME: process.env.HOME,
				PATH: '/opt/homebrew/bin:/usr/bin:/bin',
				CLOUDSDK_API_ENDPOINT_OVERRIDES_SECRETMANAGER: 'https://secretmanager.googleapis.com/',
				CLOUDSDK_CORE_DISABLE_FILE_LOGGING: 'true',
				CLOUDSDK_CORE_LOG_HTTP: 'false'
			}
		});
	const identity = invoke(['secrets', 'describe', destination, '--format=value(name)']);
	if (
		identity.status !== 0 ||
		identity.stdout.trim() !== `projects/${projectNumber}/secrets/${destination}`
	)
		return false;
	const versions = invoke([
		'secrets',
		'versions',
		'list',
		destination,
		'--format=value(name)',
		'--limit=1'
	]);
	return versions.status === 0 && versions.stdout.trim() === '';
}

async function main() {
	const argument = process.argv[2];
	if (process.argv.length !== 3 || !['--scope-only', '--issue-once'].includes(argument)) return 2;
	if (argument === '--issue-once' && !destinationIsEmpty()) {
		console.log('pinned empty destination unconfirmed');
		return 1;
	}
	let tab;
	try {
		tab = await openPrivateTab();
		const outcome = await captureGitHubToken(tab, github, store, {
			dryRun: argument === '--scope-only',
			requireCurrentForm: true,
			prepare: true
		});
		console.log(outcome);
		return outcome.startsWith('stored;') || outcome.startsWith('scope verified;') ? 0 : 1;
	} finally {
		if (tab) console.log((await tab.close()) ? 'task tab closed' : 'task tab closure unconfirmed');
	}
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
	try {
		process.exitCode = await main();
	} catch {
		console.log('GitHub runner preflight failed');
		process.exitCode = 1;
	}
}
