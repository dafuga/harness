// @harness-uid u_syfrxqlw4n
import { randomInt } from 'node:crypto';
import { isIP } from 'node:net';
import { domainToASCII } from 'node:url';
import { ExpectedCliError } from '../../core/development-tooling/errors';
import type {
	VaultHandleParts,
	VaultPasswordPolicy,
	VaultPasswordPolicyInput,
	VaultSiteTarget
} from './vaultPasswordPolicy.types';

const UPPER = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const LOWER = 'abcdefghijklmnopqrstuvwxyz';
const DIGITS = '0123456789';
const SYMBOLS = '!@#$%^&*()-_=+[]{}.,:?';
const MIN_LENGTH = 8;
const MAX_LENGTH = 128;
const DEFAULT_LENGTH = 20;
const SERVICE_RE = /^[a-z0-9][a-z0-9-]{0,47}$/u;
const LABEL_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/u;

const SITE_ALIASES = new Map<string, VaultSiteTarget>([
	['twilio', { domain: 'login.twilio.com', service: 'twilio' }],
	['login.twilio.com', { domain: 'login.twilio.com', service: 'twilio' }],
	['github', { domain: 'github.com', service: 'github' }],
	['github.com', { domain: 'github.com', service: 'github' }],
	['slack', { domain: 'buildflexity.slack.com', service: 'slack' }],
	['npm', { domain: 'www.npmjs.com', service: 'npm-web' }],
	['www.npmjs.com', { domain: 'www.npmjs.com', service: 'npm-web' }],
	['openai', { domain: 'auth.openai.com', service: 'openai-platform' }],
	['auth.openai.com', { domain: 'auth.openai.com', service: 'openai-platform' }],
	['x', { domain: 'x.com', service: 'x-com' }],
	['x.com', { domain: 'x.com', service: 'x-com' }],
	['twitter.com', { domain: 'x.com', service: 'x-com' }]
]);

const SITE_PRESETS: Record<string, { length: number; symbols: boolean; exclude?: string }> = {
	'x.com': { length: 24, symbols: true },
	'github.com': { length: 24, symbols: true },
	'www.npmjs.com': { length: 24, symbols: true }
};

/** Checks for ASCII control characters or Unicode bidi override characters. */
export function hasUnsafeControlChars(value: string): boolean {
	for (let i = 0; i < value.length; i += 1) {
		const code = value.charCodeAt(i);
		const isBidi = (code >= 0x202a && code <= 0x202e) || (code >= 0x2066 && code <= 0x2069);
		if (code < 0x20 || code === 0x7f || isBidi) return true;
	}
	return false;
}

/** Normalizes and validates a Vault site domain and derives its canonical broker service ID. */
export function resolveVaultSite(site: string, serviceOverride?: string): VaultSiteTarget {
	const raw = site.trim().toLowerCase();
	if (!raw) throw new ExpectedCliError('Site domain is required.');
	const alias = SITE_ALIASES.get(raw);
	const domain = alias?.domain ?? normalizeVaultDomain(raw);
	const service = deriveVaultService(domain, serviceOverride ?? alias?.service);
	return { domain, service };
}

/** Validates an ASCII domain name (rejects bare hosts, IPs, URLs and invalid labels). */
export function normalizeVaultDomain(input: string): string {
	const trimmed = input.trim().toLowerCase().replace(/\.$/u, '');
	const ascii = domainToASCII(trimmed).toLowerCase();
	const labels = ascii.split('.');
	const valid =
		ascii.length > 0 &&
		ascii.length <= 253 &&
		labels.length >= 2 &&
		isIP(ascii) === 0 &&
		labels.every((label) => LABEL_RE.test(label));
	if (!valid) throw new ExpectedCliError('Invalid Vault site domain.');
	return ascii;
}

/** Derives or validates a broker-compatible service identifier for a normalized domain. */
export function deriveVaultService(domain: string, override?: string): string {
	const candidate = (override ?? domain.replaceAll('.', '-')).trim().toLowerCase();
	const clipped = override ? candidate : candidate.slice(0, 48).replace(/-+$/u, '');
	if (!SERVICE_RE.test(clipped)) {
		throw new ExpectedCliError(
			'Invalid Vault service identifier (use lowercase letters, digits, hyphens).'
		);
	}
	return clipped;
}

/** Validates an account identifier (e.g., email or username) without control characters. */
export function normalizeVaultAccount(account: string): string {
	const value = account.trim();
	if (!value || Buffer.byteLength(value, 'utf8') > 1024 || hasUnsafeControlChars(value)) {
		throw new ExpectedCliError('Invalid Vault account identifier.');
	}
	return value;
}

/** Formats the canonical secret-free handle returned to agents: `vault://<domain>/<account>`. */
export function formatVaultHandle(domain: string, account: string): string {
	return `vault://${normalizeVaultDomain(domain)}/${normalizeVaultAccount(account)}`;
}

/** Parses a canonical `vault://<domain>/<account>` handle into its validated parts. */
export function parseVaultHandle(handle: string): VaultHandleParts {
	const trimmed = handle.trim();
	if (!trimmed.startsWith('vault://')) {
		throw new ExpectedCliError('Vault handle must start with vault://');
	}
	const rest = trimmed.slice('vault://'.length);
	const slash = rest.indexOf('/');
	if (slash <= 0 || slash === rest.length - 1) {
		throw new ExpectedCliError('Vault handle must have the form vault://<domain>/<account>.');
	}
	const domain = normalizeVaultDomain(rest.slice(0, slash));
	const account = normalizeVaultAccount(rest.slice(slash + 1));
	return { handle: `vault://${domain}/${account}`, domain, account };
}

/** Checks that a browser hostname matches the requested site (exact or subdomain). */
export function siteMatchesHost(site: string, hostname: string): boolean {
	const expected = normalizeVaultDomain(site);
	const actual = hostname.trim().toLowerCase().replace(/\.$/u, '');
	return actual === expected || actual.endsWith('.' + expected);
}

/** Resolves effective password length and character-set policy for a site. */
export function vaultPasswordPolicy(input: VaultPasswordPolicyInput): VaultPasswordPolicy {
	const domain = normalizeVaultDomain(input.site);
	const preset = SITE_PRESETS[domain];
	const length = resolveLength(input.length, preset?.length);
	const symbols = input.symbols ?? preset?.symbols ?? true;
	const exclude = input.exclude ?? preset?.exclude ?? '';
	if (hasUnsafeControlChars(exclude)) {
		throw new ExpectedCliError('Excluded password characters cannot contain control characters.');
	}
	return { length, symbols, exclude, sitePreset: preset ? domain : undefined };
}

/** Generates a CSPRNG password matching the policy and returns a zeroable UTF-8 Buffer. */
export function generateStrongPassword(policy: VaultPasswordPolicy): Buffer {
	const groups = activeCharsets(policy);
	const pool = groups.join('');
	if (policy.length < groups.length || pool.length < 16) {
		throw new ExpectedCliError('Password policy excludes too many characters to generate safely.');
	}
	const chars = groups.map((group) => group.charAt(randomInt(0, group.length)));
	while (chars.length < policy.length) chars.push(pool.charAt(randomInt(0, pool.length)));
	for (let i = chars.length - 1; i > 0; i -= 1) {
		const j = randomInt(0, i + 1);
		const swap = chars[i];
		chars[i] = chars[j];
		chars[j] = swap;
	}
	const buffer = Buffer.from(chars.join(''), 'utf8');
	chars.fill('');
	return buffer;
}

/** Production guard: refuses mock mode whenever any production marker is set. */
export function assertVaultMockAllowed(
	mockRequested: boolean,
	env: Record<string, string | undefined> = process.env
): void {
	if (!mockRequested) return;
	const isProd =
		env.NODE_ENV === 'production' ||
		env.HARNESS_ENV === 'production' ||
		env.HARNESS_VAULT_PRODUCTION === '1';
	if (isProd) {
		throw new ExpectedCliError('Harness Vault mock mode is forbidden in production.');
	}
}

function resolveLength(requested: number | undefined, presetLength: number | undefined): number {
	const length = requested ?? presetLength ?? DEFAULT_LENGTH;
	if (!Number.isInteger(length) || length < MIN_LENGTH || length > MAX_LENGTH) {
		throw new ExpectedCliError(
			`Password length must be an integer between ${MIN_LENGTH} and ${MAX_LENGTH}.`
		);
	}
	return length;
}

function activeCharsets(policy: VaultPasswordPolicy): string[] {
	const blocked = new Set(policy.exclude);
	const filter = (set: string) => [...set].filter((ch) => !blocked.has(ch)).join('');
	const base = [filter(UPPER), filter(LOWER), filter(DIGITS)];
	if (policy.symbols) base.push(filter(SYMBOLS));
	if (base.some((group) => group.length === 0)) {
		throw new ExpectedCliError('Password policy excluded an entire required character class.');
	}
	return base;
}
