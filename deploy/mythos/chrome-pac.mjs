import { Buffer } from 'node:buffer';
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';
import { URL } from 'node:url';
import { parseArgs as parseCliArgs } from 'node:util';

export const MYTHOS_PAC_DOMAINS = ['claude.com', 'anthropic.com', 'claude.ai'];

export function proxyHostPort(proxyUrl) {
	const parsed = new URL(proxyUrl);
	if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
		throw new Error(`Unsupported Mythos proxy protocol: ${parsed.protocol}`);
	}
	return `${parsed.hostname}:${parsed.port || '80'}`;
}

export function buildMythosPacScript(proxyUrl) {
	const hostPort = proxyHostPort(proxyUrl);
	const checks = MYTHOS_PAC_DOMAINS.map(
		(domain) => `dnsDomainIs(host, ${JSON.stringify(domain)})`
	).join(' || ');
	return `function FindProxyForURL(url, host) {\n  if (${checks}) return ${JSON.stringify(`PROXY ${hostPort}`)};\n  return "DIRECT";\n}\n`;
}

export function buildMythosPacUrl(proxyUrl) {
	const encoded = Buffer.from(buildMythosPacScript(proxyUrl), 'utf8').toString('base64');
	return `data:application/x-ns-proxy-autoconfig;base64,${encoded}`;
}

export function chromeCommandRoutesProxy(commandLine, proxyUrl) {
	const normalized = `${commandLine.trim()} `;
	const pacFlag = `--proxy-pac-url=${buildMythosPacUrl(proxyUrl)} `;
	const serverFlag = `--proxy-server=${proxyUrl.replace(/\/$/u, '')} `;
	const hostPortFlag = `--proxy-server=${proxyHostPort(proxyUrl)} `;
	return (
		normalized.includes(pacFlag) ||
		normalized.includes(serverFlag) ||
		normalized.includes(hostPortFlag)
	);
}

export function assertCdpChromeRoutedViaProxy(cdpUrl, proxyUrl) {
	const parsed = new URL(cdpUrl);
	const port = Number(parsed.port || (parsed.protocol === 'https:' ? 443 : 80));
	if (!Number.isInteger(port) || port <= 0) {
		throw new Error(`Invalid CDP port for proxy verification: ${cdpUrl}`);
	}
	const lsofBin = existsSync('/usr/sbin/lsof') ? '/usr/sbin/lsof' : 'lsof';
	const pid = execFileSync(lsofBin, ['-nP', '-t', `-iTCP:${port}`, '-sTCP:LISTEN'], {
		encoding: 'utf8',
		stdio: ['ignore', 'pipe', 'ignore']
	})
		.trim()
		.split(/\s+/u)[0];
	if (!pid) {
		throw new Error(`No browser is listening on CDP port ${port}.`);
	}
	const psBin = existsSync('/bin/ps') ? '/bin/ps' : 'ps';
	const cmd = execFileSync(psBin, ['-ww', '-p', pid, '-o', 'command='], {
		encoding: 'utf8',
		stdio: ['ignore', 'pipe', 'ignore']
	}).trim();
	if (!chromeCommandRoutesProxy(cmd, proxyUrl)) {
		throw new Error(
			`Refusing CDP Console access: browser on port ${port} lacks fail-closed Mythos proxy routing (${proxyUrl}).`
		);
	}
}

export function updateAutomationChromePlistContent(plistXml, proxyUrl) {
	const pacArg = `--proxy-pac-url=${buildMythosPacUrl(proxyUrl)}`;
	const existing = /<string>--proxy-pac-url=[^<]*<\/string>/u;
	if (existing.test(plistXml)) {
		const next = plistXml.replace(existing, `<string>${pacArg}</string>`);
		return { updated: next !== plistXml, content: next, pacArg };
	}
	const anchor = '</array>';
	const index = plistXml.indexOf(anchor);
	if (index === -1) {
		throw new Error('Invalid automation-chrome LaunchAgent plist: missing ProgramArguments array.');
	}
	const next = `${plistXml.slice(0, index)}<string>${pacArg}</string>\n${plistXml.slice(index)}`;
	return { updated: true, content: next, pacArg };
}

export async function loadPlaywright() {
	try {
		return await import('playwright');
	} catch {
		const releasesDir = join(homedir(), '.local', 'state', 'credential-broker', 'releases');
		if (existsSync(releasesDir)) {
			for (const entry of readdirSync(releasesDir)) {
				const candidate = join(releasesDir, entry, 'node_modules', 'playwright', 'index.mjs');
				if (existsSync(candidate)) return import(candidate);
			}
		}
		throw new Error('Playwright module is unavailable for Anthropic Console automation.');
	}
}

export function parseConsoleArgs(argv) {
	const env = process.env;
	const { values } = parseCliArgs({
		args: argv,
		options: {
			mode: { type: 'string', default: 'create' },
			proxy: { type: 'string', default: 'http://127.0.0.1:18888' },
			'profile-dir': { type: 'string', default: env.MYTHOS_CONSOLE_PROFILE ?? '' },
			'cdp-url': { type: 'string', default: env.MYTHOS_CONSOLE_CDP ?? '' },
			'keys-url': {
				type: 'string',
				default: env.MYTHOS_KEYS_URL ?? 'https://platform.claude.com/settings/keys'
			},
			'country-url': {
				type: 'string',
				default: env.MYTHOS_COUNTRY_URL ?? 'https://ipinfo.io/country'
			},
			'key-name': {
				type: 'string',
				default: `mythos-runner-${new Date().toISOString().slice(0, 10)}`
			},
			'revoke-id': { type: 'string', default: '' },
			email: { type: 'string', default: 'danielfugere28@gmail.com' },
			'alert-item': { type: 'string', default: env.MYTHOS_ALERT_ITEM ?? '' }
		}
	});
	return {
		mode: values.mode,
		proxy: values.proxy,
		profileDir: values['profile-dir'],
		cdpUrl: values['cdp-url'] || (values['profile-dir'] ? '' : 'http://127.0.0.1:9333'),
		keysUrl: values['keys-url'],
		countryUrl: values['country-url'],
		keyName: values['key-name'],
		revokeKeyId: values['revoke-id'],
		email: values.email,
		alertItem: values['alert-item']
	};
}

export async function readCreatedSecret(page) {
	const deadline = Date.now() + 12_000;
	while (Date.now() < deadline) {
		const secret = await page.evaluate(() => {
			const root =
				globalThis.document.querySelector(
					'[role="dialog"]:last-of-type, [role="alertdialog"]:last-of-type'
				) || globalThis.document.body;
			for (const node of root.querySelectorAll('input, textarea, code, pre, span, p, div')) {
				const raw = ('value' in node && node.value ? node.value : node.textContent) || '';
				const m = /sk-ant-(?!admin)[A-Za-z0-9_-]{25,}/u.exec(raw.trim());
				if (m && !raw.includes('...')) return m[0];
			}
			return '';
		});
		if (secret) return secret;
		await page.waitForTimeout(200);
	}
	throw new Error('Captured key did not match Anthropic workspace API key format.');
}

export async function lookupConsoleKeyHint(page, org, id) {
	return page.evaluate(
		async ({ id: targetId, org: orgId }) => {
			const r = await globalThis
				.fetch(`/api/console/organizations/${orgId}/api_keys`)
				.catch(() => null);
			const list = r?.ok ? await r.json().catch(() => null) : null;
			const items = Array.isArray(list) ? list : (list?.data ?? []);
			return items.find((k) => k?.id === targetId)?.partial_key_hint ?? '';
		},
		{ id, org }
	);
}

export async function revokeKeyViaConsoleApi(page, org, id) {
	const res = await page.evaluate(
		async ({ id: targetId, org: orgId }) => {
			for (const [m, body] of [
				['DELETE', undefined],
				['POST', JSON.stringify({ status: 'inactive' })]
			]) {
				const r = await globalThis.fetch(
					`/api/console/organizations/${orgId}/api_keys/${encodeURIComponent(targetId)}`,
					{ method: m, headers: body ? { 'Content-Type': 'application/json' } : undefined, body }
				);
				if (r.ok) return { ok: true, status: r.status };
			}
			return { ok: false, status: 400 };
		},
		{ id, org }
	);
	if (!res.ok) throw new Error(`Console key revocation returned HTTP ${res.status}.`);
}
