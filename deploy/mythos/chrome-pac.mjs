import { Buffer } from 'node:buffer';
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { URL } from 'node:url';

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
	const pid = execFileSync('/usr/sbin/lsof', ['-nP', '-t', `-iTCP:${port}`, '-sTCP:LISTEN'], {
		encoding: 'utf8',
		stdio: ['ignore', 'pipe', 'ignore']
	})
		.trim()
		.split(/\s+/u)[0];
	if (!pid) {
		throw new Error(`No browser is listening on CDP port ${port}.`);
	}
	const cmd = execFileSync('/bin/ps', ['-ww', '-p', pid, '-o', 'command='], {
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
