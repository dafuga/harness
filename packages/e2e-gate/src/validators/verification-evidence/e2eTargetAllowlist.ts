import type { E2eAllowedOrigin, E2eTargetName } from './E2eConfig.types';

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);
const BLOCKED_PROD_PATTERN = /(^|[.-])(preprod|prod|production)([.-]|$)/i;

/** Return true when hostname is a loopback address. */
export function isLoopbackHost(hostname: string): boolean {
	return LOOPBACK_HOSTS.has(hostname.toLowerCase());
}

/** Return true when hostname matches a blocked production/preprod label. */
export function isBlockedProductionHost(hostname: string): boolean {
	return BLOCKED_PROD_PATTERN.test(hostname.trim().toLowerCase());
}

function parseIpv4Octets(hostname: string): number[] | null {
	const parts = hostname.split('.');
	if (parts.length !== 4) return null;
	const octets: number[] = [];
	for (const part of parts) {
		if (!/^\d{1,3}$/.test(part)) return null;
		const value = Number(part);
		if (value < 0 || value > 255) return null;
		octets.push(value);
	}
	return octets;
}

const PRIVATE_IPV4_RANGES: ReadonlyArray<readonly [number, number, number]> = [
	[10, 0, 255],
	[172, 16, 31],
	[192, 168, 168],
	[169, 254, 254],
	[100, 64, 127]
];

function isPrivateIpv4(octets: number[]): boolean {
	const [a, b] = octets;
	return PRIVATE_IPV4_RANGES.some(([first, minB, maxB]) => a === first && b >= minB && b <= maxB);
}

function isPrivateIpv6OrZero(normalized: string): boolean {
	if (normalized === '0.0.0.0' || normalized === '::') return true;
	return (
		normalized.startsWith('fe80:') || normalized.startsWith('fc') || normalized.startsWith('fd')
	);
}

/** Return true when hostname is a private RFC-1918, link-local, or cloud metadata IP. */
export function isPrivateOrMetadataHost(hostname: string): boolean {
	const normalized = hostname
		.trim()
		.toLowerCase()
		.replace(/^\[|\]$/g, '');
	if (isPrivateIpv6OrZero(normalized)) return true;
	const octets = parseIpv4Octets(normalized);
	return octets ? isPrivateIpv4(octets) : false;
}

/** Return the effective TCP port for an http/https URL. */
export function effectivePort(url: URL): number {
	if (url.port) return Number(url.port);
	return url.protocol === 'https:' ? 443 : 80;
}

function validateRemoteTargetHost(targetName: E2eTargetName, host: string): string | null {
	if (isBlockedProductionHost(host)) {
		return `Target "${targetName}" host "${host}" matches a blocked prod/preprod pattern.`;
	}
	if (!isLoopbackHost(host) && isPrivateOrMetadataHost(host)) {
		return `Target "${targetName}" host "${host}" points to a private LAN or metadata IP.`;
	}
	return null;
}

function parseHttpUrl(targetName: E2eTargetName, rawUrl: string): URL | string {
	let parsed: URL;
	try {
		parsed = new URL(rawUrl);
	} catch {
		return `Target "${targetName}" is not a valid URL.`;
	}
	if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
		return `Target "${targetName}" must use http or https.`;
	}
	if (parsed.username || parsed.password) {
		return `Target "${targetName}" must not embed credentials in URL.`;
	}
	return parsed;
}

/** Validate a configured target URL for local, dev, or staging use. */
export function validateTargetUrl(
	targetName: E2eTargetName,
	rawUrl: string
): { ok: true; origin: E2eAllowedOrigin } | { ok: false; reason: string } {
	const parsed = parseHttpUrl(targetName, rawUrl);
	if (typeof parsed === 'string') return { ok: false, reason: parsed };
	const host = parsed.hostname.toLowerCase();
	if (targetName === 'local' && !isLoopbackHost(host)) {
		return { ok: false, reason: 'Target "local" must point to a loopback address.' };
	}
	if (targetName !== 'local') {
		const remoteError = validateRemoteTargetHost(targetName, host);
		if (remoteError) return { ok: false, reason: remoteError };
	}
	return {
		ok: true,
		origin: {
			protocol: parsed.protocol as 'http:' | 'https:',
			hostname: host,
			port: effectivePort(parsed)
		}
	};
}

/** Check whether a proxy CONNECT/HTTP destination is permitted by the allowlist. */
export function isAllowedProxyTarget(
	hostname: string,
	port: number,
	allowedOrigins: readonly E2eAllowedOrigin[]
): boolean {
	const host = hostname
		.trim()
		.toLowerCase()
		.replace(/^\[|\]$/g, '');
	if (!host || !Number.isInteger(port) || port < 1 || port > 65535) return false;
	if (isLoopbackHost(host)) return true;
	if (isBlockedProductionHost(host) || isPrivateOrMetadataHost(host)) return false;
	return allowedOrigins.some((origin) => origin.hostname === host && origin.port === port);
}
