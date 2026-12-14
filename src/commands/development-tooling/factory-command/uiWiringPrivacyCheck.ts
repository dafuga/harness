import { execFileSync } from 'node:child_process';
import { homedir } from 'node:os';
import { basename } from 'node:path';

const ALLOWED_EMAIL_DOMAINS = new Set([
	'example.com',
	'example.org',
	'example.net',
	'example.test',
	'example.invalid',
	'harness.test',
	'candidate.invalid'
]);

const SYNTHETIC_IDENTITY_DOMAINS = new Set([
	...ALLOWED_EMAIL_DOMAINS,
	'harness.local',
	'localhost',
	'local'
]);

const EXAMPLE_NAMES = new Set(['sam example', 'alex rivera', 'jordan lee', 'casey park']);
const HOME_PATH_RE = /(?:\/Users\/[A-Za-z0-9._-]+\/|\/home\/[A-Za-z0-9._-]+\/|[A-Za-z]:\\Users\\[A-Za-z0-9._-]+\\)/;
const EMAIL_RE = /\b[A-Za-z0-9._%+-]+@([A-Za-z0-9.-]+\.[A-Za-z]{2,})\b/g;

type GitIdentity = { name: string; email: string };
const cachedIdentity = new Map<string, GitIdentity>();

function readGitConfigValue(root: string, key: string): string {
	try {
		return execFileSync('git', ['-C', root, 'config', '--get', key], {
			encoding: 'utf8',
			stdio: ['ignore', 'pipe', 'ignore']
		}).trim();
	} catch {
		return '';
	}
}

/** Read git user.name and user.email dynamically at runtime (never hardcoded in source). */
export function readRuntimeGitIdentity(root = process.cwd()): GitIdentity {
	const hit = cachedIdentity.get(root);
	if (hit) return hit;
	const id: GitIdentity = {
		name: readGitConfigValue(root, 'user.name'),
		email: readGitConfigValue(root, 'user.email')
	};
	cachedIdentity.set(root, id);
	return id;
}

function escapeRegExp(s: string): string {
	return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export type PrivacyCheckOptions = {
	root?: string;
	gitUserName?: string;
	gitUserEmail?: string;
	homeDir?: string;
};

/** Refuse personal git user name/email, non-example emails, or local home paths in sample data or landed code. */
export function privacyIssuesInText(text: string, label: string, opts: PrivacyCheckOptions = {}): string[] {
	if (!text) return [];
	const issues: string[] = [];
	const id =
		opts.gitUserName !== undefined || opts.gitUserEmail !== undefined
			? { name: opts.gitUserName ?? '', email: opts.gitUserEmail ?? '' }
			: readRuntimeGitIdentity(opts.root);

	const name = id.name.trim();
	if (name.length >= 4 && !EXAMPLE_NAMES.has(name.toLowerCase())) {
		if (new RegExp(`\\b${escapeRegExp(name)}\\b`, 'i').test(text)) {
			issues.push(`Privacy violation in ${label}: contains git user.name; use neutral sample name (e.g. "Sam Example")`);
		}
	}

	const email = id.email.trim();
	if (email && email.includes('@') && text.toLowerCase().includes(email.toLowerCase())) {
		issues.push(`Privacy violation in ${label}: contains git user.email; use an @example.com address`);
	}

	// Match personal handle/full name derived dynamically from git email local-part or home folder basename (e.g. "First Last" -> "firstlast")
	const home = (opts.homeDir ?? homedir()).trim();
	const handles = new Set<string>();
	if (email.includes('@')) {
		const [localPart, domainPart = ''] = email.split('@');
		const domainLower = domainPart.trim().toLowerCase();
		const localStem = localPart.replace(/[^a-z]/gi, '').toLowerCase();
		if (localStem.length >= 6 && !SYNTHETIC_IDENTITY_DOMAINS.has(domainLower)) {
			handles.add(localStem);
		}
	}
	const homeBase = home ? basename(home).replace(/[^a-z]/gi, '').toLowerCase() : '';
	if (homeBase.length >= 6 && homeBase !== 'runner' && homeBase !== 'ubuntu' && homeBase !== 'vscode') {
		handles.add(homeBase);
	}
	if (handles.size) {
		const words = text.match(/[A-Za-z]{2,20}/g) ?? [];
		for (let i = 0; i < words.length; i++) {
			const single = words[i].toLowerCase();
			const pair = i + 1 < words.length ? `${single} ${words[i + 1].toLowerCase()}` : '';
			const pairSquashed = pair ? pair.replace(/\s+/g, '') : '';
			if (
				(!EXAMPLE_NAMES.has(single) && handles.has(single)) ||
				(pair && !EXAMPLE_NAMES.has(pair) && handles.has(pairSquashed))
			) {
				issues.push(
					`Privacy violation in ${label}: contains personal name matching local user identity; use neutral sample name (e.g. "Sam Example")`
				);
				break;
			}
		}
	}

	for (const m of text.matchAll(EMAIL_RE)) {
		const domain = (m[1] ?? '').toLowerCase();
		if (domain && !ALLOWED_EMAIL_DOMAINS.has(domain)) {
			issues.push(`Privacy violation in ${label}: non-example email domain "@${domain}"; use @example.com`);
			break;
		}
	}

	if (HOME_PATH_RE.test(text) || (home.length > 6 && text.includes(home))) {
		issues.push(`Privacy violation in ${label}: contains local home directory path; use repo-relative paths only`);
	}
	return issues;
}

function collectPlanPrivacyIssues(
	val: unknown,
	path: string,
	opts: PrivacyCheckOptions,
	out: string[]
): void {
	if (out.length >= 8) return;
	if (typeof val === 'string') {
		for (const err of privacyIssuesInText(val, path, opts)) {
			out.push(err);
			if (out.length >= 8) return;
		}
		return;
	}
	if (Array.isArray(val)) {
		for (let i = 0; i < val.length; i++) {
			collectPlanPrivacyIssues(val[i], `${path}[${i}]`, opts, out);
			if (out.length >= 8) return;
		}
		return;
	}
	if (val && typeof val === 'object') {
		for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
			const seg = /^[A-Za-z_$][\w$]*$/.test(k) ? `.${k}` : `[${JSON.stringify(k)}]`;
			for (const err of privacyIssuesInText(k, `${path}${seg} (key)`, opts)) {
				out.push(err);
				if (out.length >= 8) return;
			}
			collectPlanPrivacyIssues(v, `${path}${seg}`, opts, out);
			if (out.length >= 8) return;
		}
	}
}

/** Check a plan's sample data (states, design, bindings) for personal names, emails, or home paths, naming exact field paths. */
export function privacyIssuesInPlan(plan: unknown, opts: PrivacyCheckOptions = {}): string[] {
	if (!plan || typeof plan !== 'object') return [];
	const rec = plan as Record<string, unknown>;
	const prefix = `plan(${String(rec.target ?? 'unknown')})`;
	const out: string[] = [];
	collectPlanPrivacyIssues(
		{ states: rec.states ?? [], design: rec.design ?? [], bindings: rec.bindings ?? [] },
		prefix,
		opts,
		out
	);
	return [...new Set(out)];
}
