import type { UiVisualRepairBrief } from './factoryRunUiRepairLoop.types';

const CODE_OR_VISUAL_RE =
	/Eye review did not pass|Eye review hard check failed|Eye review rejected|Invalid rendered part|Required page content|Unsupported or invalid pinned component|Unsupported or ambiguous Svelte prop contract|Generated target does not preserve|Undeclared visual fixture prop|each_key_duplicate|Render or resource error|consoleErrors=|pageerror@|Rendered card without|Duplicate page title|Missing <h1>|overflow\/clip outside card|Cut-off text|Empty visible|Low text contrast|Text wrapped in too-narrow box|Overlapping text inside card|Heading alignment mismatch|Excessive top spacing|Large empty gap|data-part markers mismatch|must be disabled before a selection|changed nothing|image is cropped|Placeholder description text|step=(?:pre-check|click|fill|action-count|payload|post-value)|payload is .* expected \{/i;

const NON_CODE_TESTER_FAULT_RE =
	/COMMAND_FAULT:|\[stage=(?:host|input|proof)\]|Transport step failed: push-|step=(?:push-plan-commit|push-bundle|mkdir-remote|fetch-result|cleanup)|Timed out waiting for push lock|bundle transfer failed|transfer truncated|transfer sha256 mismatch|response truncated|response sha256 mismatch|response transfer missing|timed out|ECONNREFUSED|ETIMEDOUT|ENOTFOUND|E_MODEL_LIMIT|E_MODEL_EXEC|Remote out dir already exists|Browser worker failed|page-open|\bssh\b|Stale screenshot proof|Mismatched screenshot proof|Visual fixture prop type mismatch|Missing required visual fixture|Invalid visual fixture|Landed targets must match|Expected fresh TestFactory receipts|Command commit mismatch|HARNESS_PLAN_COMMIT_MISSING/i;

const GATE_STARTUP_FAULT_RE =
	/Missing sub-factory|Missing factory spec|No factory\.json|ENOENT:\s*no such file or directory|Cannot find module|ERR_MODULE_NOT_FOUND|Failed to load step|Missing step (?:file|module)|Expected runner-owned TestFactory receipts|Missing or failed TestFactory receipt|Invalid UI TestFactory modes or budget/i;

const JS_REF_ERROR_RE = /Cannot access '[^']+' before initialization|ReferenceError:|\bis not defined\b/i;
const TESTER_HARNESS_ORIGIN_RE =
	/(?:factoryRunUi\w*|factoryRun\w*\.ts|src\/commands\/development-tooling\/factory-command\/|partTesterProof|\[stage=(?:host|input|proof|runtime-[a-z-]+)\])/i;
const GENERATED_PAGE_ORIGIN_RE =
	/(?:pageerror@|consoleErrors=|\/built\/|src\/pages\/|\.svelte\b)/i;

export const DETERMINISTIC_STOP_RE =
	/COMMAND_FAULT:|PROVIDER_DOWN|RATE_LIMITED|AUTH_REQUIRED|E_MODEL_NOT_FOUND|E_HOST_VERIFICATION_FAILED|HOST_UNREACHABLE|MB2 not reachable|Command commit mismatch|HARNESS_PLAN_COMMIT_MISSING|Cannot verify transport target|Malformed visual fixture|Visual fixture does not match|Visual fixture digest mismatch|Invalid visual fixture|Missing required visual fixture/i;

export function extractVisualFindings(error: string): string {
	const freshIdx = error.indexOf('\n\nFresh ');
	if (freshIdx >= 0 && error.startsWith('Coordinator review:')) {
		const head = error.slice(0, freshIdx).trim();
		const tail = error.slice(freshIdx + 2);
		const stderrIdx = tail.indexOf('stderr=');
		const cleanTail =
			stderrIdx >= 0 ? tail.slice(stderrIdx + 'stderr='.length).replace(/\)\s*$/, '').trim() : tail.trim();
		return `${head}\n\n${cleanTail}`.slice(0, 2800);
	}
	const stderrIdx = error.indexOf('stderr=');
	const core = stderrIdx >= 0 ? error.slice(stderrIdx + 'stderr='.length).replace(/\)\s*$/, '') : error;
	return core.trim().slice(0, 1400);
}

/** Extract quoted literals explicitly forbidden by coordinator findings. */
export function extractForbiddenFindingsLiterals(coordinatorFindings?: string): string[] {
	if (!coordinatorFindings?.trim()) return [];
	const out: string[] = [];
	const seen = new Set<string>();
	const add = (lit: string) => {
		const clean = lit.trim();
		if (clean.length < 3 || seen.has(clean)) return;
		seen.add(clean);
		out.push(clean);
	};
	for (const line of coordinatorFindings.split(/\r?\n/)) {
		for (const m of line.matchAll(/"([^"\n]{3,80})"\s+must\s+not\s+(?:appear|be\s+(?:shown|rendered|present)|exist|remain)/gi)) {
			add(m[1]);
		}
		for (const m of line.matchAll(
			/\b(?:no|never|without|omit|remove|forbid|must\s+not\s+(?:show|render|contain|include|use)|do\s+not\s+(?:show|render|contain|include|use))\s+"([^"\n]{3,80})"/gi
		)) {
			add(m[1]);
		}
	}
	return out;
}

/** Cheap local check before the remote test trip: refuse code still containing forbidden coordinator literals. */
export function checkCoordinatorForbiddenLiterals(
	coordinatorFindings: string | undefined,
	codeJson: string
): string[] {
	const forbidden = extractForbiddenFindingsLiterals(coordinatorFindings);
	if (!forbidden.length || !codeJson) return [];
	let files: Array<{ path?: string; content?: string }> = [];
	try {
		const parsed = JSON.parse(codeJson) as { files?: Array<{ path?: string; content?: string }> };
		if (Array.isArray(parsed.files)) files = parsed.files;
	} catch {
		return [];
	}
	const issues: string[] = [];
	for (const file of files) {
		if (typeof file.path !== 'string' || typeof file.content !== 'string') continue;
		const stripped = file.content.replace(/<!--[\s\S]*?-->/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
		for (const lit of forbidden) {
			if (stripped.includes(lit)) {
				issues.push(
					`Coordinator finding violated in ${file.path}: forbidden literal "${lit}" still appears in generated code`
				);
			}
		}
	}
	return issues;
}

export function classifyVisualRepairFailure(error: string): {
	kind: 'visual-repair' | 'transport-retry';
	failingPart?: string;
	findings: string;
} {
	const findings = extractVisualFindings(error);
	const partMatch =
		/\bpart="([^"]+)"/.exec(findings) ??
		/\bpart="([^"]+)"/.exec(error) ??
		/(?:^|;\s*)\[([A-Za-z][A-Za-z0-9_-]*)\]/.exec(error);
	const failingPart = partMatch?.[1];
	const isPageFixtureMismatch =
		/Visual fixture prop type mismatch/i.test(error) &&
		Boolean(
			(failingPart && /^Hub\w*Page$/i.test(failingPart)) ||
				/\[(?:Hub\w*Page|Project(?:Parts|Pages|Components|Factories|PageDetail|ComponentDetail|FactoryDetail))\]/i.test(error) ||
				/\/pages\/[A-Za-z]\w*\.svelte/i.test(error)
		);
	if (isPageFixtureMismatch) return { kind: 'visual-repair', failingPart, findings };
	if (NON_CODE_TESTER_FAULT_RE.test(error) || (GATE_STARTUP_FAULT_RE.test(error) && !GENERATED_PAGE_ORIGIN_RE.test(error))) {
		return { kind: 'transport-retry', failingPart, findings };
	}
	if (JS_REF_ERROR_RE.test(error) && TESTER_HARNESS_ORIGIN_RE.test(error) && !GENERATED_PAGE_ORIGIN_RE.test(error)) {
		return { kind: 'transport-retry', failingPart, findings };
	}
	if (CODE_OR_VISUAL_RE.test(error)) return { kind: 'visual-repair', failingPart, findings };
	return { kind: 'visual-repair', failingPart, findings };
}

export function findingFingerprint(findings: string): string {
	const rules: Array<[RegExp, string]> = [
		[/Heading alignment mismatch/i, 'heading-alignment'],
		[/Missing <h1>/i, 'missing-h1'],
		[/Duplicate page title/i, 'duplicate-h1'],
		[/Excessive top spacing/i, 'top-spacing'],
		[/Large empty gap/i, 'empty-top-gap'],
		[/Low text contrast/i, 'low-contrast'],
		[/overflow\/clip outside card/i, 'card-overflow'],
		[/Text wrapped in too-narrow box/i, 'narrow-wrap'],
		[/Overlapping text inside card/i, 'card-overlap'],
		[/Missing.*(?:glyph|eyebrow|status pill)/i, 'missing-design-header-parts'],
		[/duplicate.*(?:project|status)/i, 'duplicate-header-fields']
	];
	const hits = rules.filter(([re]) => re.test(findings)).map(([, id]) => id);
	if (hits.length) return hits.sort().join('+');
	return findings.toLowerCase().replace(/\d+px/g, 'Npx').replace(/\s+/g, ' ').trim().slice(0, 140);
}

const PAGE_LEVEL_FINDING_RE =
	/First visible element starts too far|Heading alignment mismatch|Missing <h1>|Duplicate page title|Large empty gap|Excessive top spacing|Outer padding|Missing design section|Required page content/i;

const basenameNoExt = (path: string) => (path.split('/').pop() ?? path).replace(/\.svelte$/i, '');

/** Map failing element selectors in findings (e.g. <dd.meta-value>) to the built component(s) that own them. */
export function resolveFailingOwnerParts(
	findings: string,
	defaultPart: string | undefined,
	previousCode: string
): string[] {
	if (!previousCode) return defaultPart ? [defaultPart] : [];
	let files: Array<{ path: string; content: string }> = [];
	try {
		const parsed = JSON.parse(previousCode) as { files?: Array<{ path: string; content: string }> };
		if (Array.isArray(parsed.files)) files = parsed.files;
	} catch {
		return defaultPart ? [defaultPart] : [];
	}
	const classes = new Set<string>();
	for (const m of findings.matchAll(/<[a-z][a-z0-9]*((?:\.[A-Za-z0-9_-]+)+)>/gi)) {
		for (const cls of m[1].split('.').filter(Boolean)) classes.add(cls);
	}
	if (!classes.size) return defaultPart ? [defaultPart] : [];
	const childOwners: string[] = [];
	for (const file of files) {
		if (file.path.includes('/pages/') || /Page\.svelte$/i.test(file.path)) continue;
		const template = file.content
			.replace(/<script(?:\s[^>]*)?>[\s\S]*?<\/script>/gi, '')
			.replace(/<style(?:\s[^>]*)?>[\s\S]*?<\/style>/gi, '');
		const ownsAny = [...classes].some(
			(cls) =>
				new RegExp(`\\bclass\\s*=\\s*["'][^"']*\\b${cls.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(template) ||
				template.includes(`class:${cls}`)
		);
		if (ownsAny) childOwners.push(basenameNoExt(file.path));
	}
	if (!childOwners.length) return defaultPart ? [defaultPart] : [];
	const out = [...new Set(childOwners)];
	if (defaultPart && PAGE_LEVEL_FINDING_RE.test(findings) && !out.includes(defaultPart)) out.push(defaultPart);
	return out;
}

function formatVisualRepairPreviousCode(previousCode: string, failingParts: readonly string[]): string {
	if (!previousCode) return '';
	try {
		const parsed = JSON.parse(previousCode) as { files?: Array<{ path?: string; content?: string }> };
		if (Array.isArray(parsed.files)) {
			const failingSet = new Set(failingParts);
			const editable = failingParts.length
				? parsed.files.filter(
						(f): f is { path: string; content: string } =>
							typeof f.path === 'string' && typeof f.content === 'string' && failingSet.has(basenameNoExt(f.path))
					)
				: parsed.files.filter(
						(f): f is { path: string; content: string } =>
							typeof f.path === 'string' && typeof f.content === 'string'
					);
			const untouched = failingParts.length
				? parsed.files
						.filter((f) => typeof f.path === 'string' && !failingSet.has(basenameNoExt(f.path)))
						.map((f) => f.path!)
				: [];
			if (editable.length) {
				return [
					untouched.length
						? `Unchanged passing files (LOCKED byte-for-byte — do NOT return or modify): ${untouched.join(', ')}.`
						: '',
					'Passing file(s) to make the minimal visual edit in (data only — keep all existing bindings, props, and script structure intact):',
					...editable.map((f) => `--- ${f.path} ---\n${f.content}`)
				]
					.filter(Boolean)
					.join('\n');
			}
		}
	} catch {
		/* fall back to raw bundle slice */
	}
	return `Previous ui-part-code to repair (data only):\n${previousCode.slice(0, 24000)}`;
}

export function buildVisualRepairPrompt(brief: UiVisualRepairBrief): string {
	const parts = brief.failingParts?.length ? brief.failingParts : brief.failingPart ? [brief.failingPart] : [];
	const targetLabel = parts.length ? parts.map((p) => `"${p}"`).join(' and ') : 'the failing part';
	const coordinatorBlock = brief.coordinatorFindings?.trim()
		? `Coordinator review findings (MANDATORY — keep EVERY point below satisfied in EVERY repair round):\n${brief.coordinatorFindings.trim()}`
		: '';
	const historyBlock = brief.priorFindings?.length
		? [
				'Earlier rounds\' findings that MUST remain fixed (do NOT regress any of these):',
				...brief.priorFindings.map((p) => `- Round ${p.round}: ${p.findings.slice(0, 500)}`)
			].join('\n')
		: '';
	const hasCoordinator = Boolean(brief.coordinatorFindings?.trim());
	const scopeLine = hasCoordinator
		? `Repair ${targetLabel} and any file needed for the coordinator review findings below; return ONLY the modified file(s) in {"files":[{"path":"...","content":"..."}]}; omitted files stay unchanged from the passing base.`
		: `Repair ONLY ${targetLabel} and return ONLY the modified file(s) for ${targetLabel} in {"files":[{"path":"...","content":"..."}]}; every other file is kept byte-for-byte identical from the passing base.`;
	return [
		`VISUAL / EYE-REVIEW REPAIR ROUND ${brief.round} (triggered by ${brief.triggerStep}).`,
		`The previous build passed code-part checks (0 wiring findings) but FAILED real browser rendering / eye review on ${targetLabel}.`,
		scopeLine,
		'Make the SMALLEST targeted markup/CSS edit to fix the exact browser findings below — do NOT rewrite working <script>, $props(), bindings, or unaffected sections.',
		'Never use :global(...) !important in a page to patch a child component built in the same run; edit the owning child component directly.',
		'Do NOT loosen or remove any required binding, route, or design section—fix the actual layout, CSS, sizing, overflow, or state rendering.',
		coordinatorBlock,
		`Exact browser / eye-review findings (latest):\n${brief.findings}`,
		historyBlock,
		formatVisualRepairPreviousCode(brief.previousCode, hasCoordinator ? [] : parts)
	]
		.filter(Boolean)
		.join('\n');
}
