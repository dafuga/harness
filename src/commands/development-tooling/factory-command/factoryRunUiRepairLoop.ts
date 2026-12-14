export type UiVisualRepairTriggerStep = 'test-part-and-eye-review' | 'run-test-factory';

export interface UiVisualRepairRound {
	round: number;
	triggerStep: UiVisualRepairTriggerStep;
	kind: 'visual-repair' | 'transport-retry';
	failingPart?: string;
	reason: string;
	resultError?: string;
	effort?: 'medium' | 'high';
	outcome: 'passed' | 'failed';
}

export interface UiVisualRepairBrief {
	round: number;
	triggerStep: UiVisualRepairTriggerStep;
	failingPart?: string;
	failingParts?: string[];
	coordinatorFindings?: string;
	findings: string;
	priorFindings?: Array<{ round: number; findings: string }>;
	previousCode: string;
	effort: 'medium' | 'high';
	preferFallbackModel?: boolean;
}

const CODE_OR_VISUAL_RE =
	/Eye review did not pass|Eye review hard check failed|Eye review rejected|Invalid rendered part|Required page content|Unsupported or invalid pinned component|Unsupported or ambiguous Svelte prop contract|Generated target does not preserve|consoleErrors=|pageerror@|Rendered card without|Duplicate page title|Missing <h1>|overflow\/clip outside card|Cut-off text|Empty visible|Low text contrast|Text wrapped in too-narrow box|Overlapping text inside card|Heading alignment mismatch|Excessive top spacing|Large empty gap|data-part markers mismatch|must be disabled before a selection|changed nothing|step=(?:pre-check|click|fill|action-count|payload|post-value)|payload is .* expected \{/i;

const NON_CODE_TESTER_FAULT_RE =
	/\[stage=(?:host|input|proof)\]|Transport step failed: push-|step=(?:push-plan-commit|push-bundle|mkdir-remote|fetch-result|cleanup)|Timed out waiting for push lock|bundle transfer failed|transfer truncated|transfer sha256 mismatch|response truncated|response sha256 mismatch|response transfer missing|timed out|ECONNREFUSED|ETIMEDOUT|ENOTFOUND|E_MODEL_LIMIT|E_MODEL_EXEC|Remote out dir already exists|Browser worker failed|page-open|\bssh\b|Stale screenshot proof|Mismatched screenshot proof|Visual fixture prop|Missing required visual fixture|Undeclared visual fixture|Invalid visual fixture|Landed targets must match|Expected fresh TestFactory receipts/i;

const GATE_STARTUP_FAULT_RE =
	/Missing sub-factory|Missing factory spec|No factory\.json|ENOENT:\s*no such file or directory|Cannot find module|ERR_MODULE_NOT_FOUND|Failed to load step|Missing step (?:file|module)|Expected runner-owned TestFactory receipts|Missing or failed TestFactory receipt|Invalid UI TestFactory modes or budget/i;

const JS_REF_ERROR_RE = /Cannot access '[^']+' before initialization|ReferenceError:|\bis not defined\b/i;
const TESTER_HARNESS_ORIGIN_RE =
	/(?:factoryRunUi\w*|factoryRun\w*\.ts|src\/commands\/development-tooling\/factory-command\/|partTesterProof|\[stage=(?:host|input|proof|runtime-[a-z-]+)\])/i;
const GENERATED_PAGE_ORIGIN_RE =
	/(?:pageerror@|consoleErrors=|\/built\/|src\/pages\/|\.svelte\b)/i;

const DETERMINISTIC_STOP_RE =
	/PROVIDER_DOWN|RATE_LIMITED|AUTH_REQUIRED|E_MODEL_NOT_FOUND|Malformed visual fixture|Visual fixture does not match|Visual fixture digest mismatch|Invalid visual fixture|Missing required visual fixture|Undeclared visual fixture/i;

const MAX_VISUAL_REPAIR_ROUNDS = 3;
const MAX_TRANSPORT_RETRIES = 2;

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

/** Extract quoted literals explicitly forbidden by coordinator findings (e.g. `no "No screenshot yet"`, `"foo" must not appear`). */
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
		// Pattern 1: "literal" must not appear / must not be rendered / must not exist
		for (const m of line.matchAll(/"([^"\n]{3,80})"\s+must\s+not\s+(?:appear|be\s+(?:shown|rendered|present)|exist|remain)/gi)) {
			add(m[1]);
		}
		// Pattern 2: no "literal" / never "literal" / without "literal" / omit "literal" / remove "literal" / do not show "literal"
		for (const m of line.matchAll(
			/\b(?:no|never|without|omit|remove|forbid|must\s+not\s+(?:show|render|contain|include|use)|do\s+not\s+(?:show|render|contain|include|use))\s+"([^"\n]{3,80})"/gi
		)) {
			add(m[1]);
		}
	}
	return out;
}

/** Cheap local check before the remote test trip: refuse code that still contains a quoted literal forbidden by coordinator findings. */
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
				/\[(?:Hub\w*Page|Project(?:Parts|Pages|Components|Factories|PageDetail|ComponentDetail|FactoryDetail))\]/i.test(
					error
				) ||
				/\/pages\/[A-Za-z]\w*\.svelte/i.test(error)
		);
	if (isPageFixtureMismatch) {
		return { kind: 'visual-repair', failingPart, findings };
	}
	if (NON_CODE_TESTER_FAULT_RE.test(error) || (GATE_STARTUP_FAULT_RE.test(error) && !GENERATED_PAGE_ORIGIN_RE.test(error))) {
		return { kind: 'transport-retry', failingPart, findings };
	}
	if (JS_REF_ERROR_RE.test(error) && TESTER_HARNESS_ORIGIN_RE.test(error) && !GENERATED_PAGE_ORIGIN_RE.test(error)) {
		return { kind: 'transport-retry', failingPart, findings };
	}
	if (CODE_OR_VISUAL_RE.test(error)) {
		return { kind: 'visual-repair', failingPart, findings };
	}
	// Unknown failure kind: treat as repairable with the raw findings text rather than silently re-running unchanged code.
	return { kind: 'visual-repair', failingPart, findings };
}

function findingFingerprint(findings: string): string {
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

function basenameNoExt(path: string): string {
	return (path.split('/').pop() ?? path).replace(/\.svelte$/i, '');
}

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
		const isPage = file.path.includes('/pages/') || /Page\.svelte$/i.test(file.path);
		if (isPage) continue;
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
	if (defaultPart && PAGE_LEVEL_FINDING_RE.test(findings) && !out.includes(defaultPart)) {
		out.push(defaultPart);
	}
	return out;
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
	return [
		`VISUAL / EYE-REVIEW REPAIR ROUND ${brief.round} (triggered by ${brief.triggerStep}).`,
		`The previous build passed code-part checks but FAILED real browser rendering / eye review on ${targetLabel}.`,
		`Repair ONLY ${targetLabel} to fix EVERY exact finding below; keep every other file in ui-part-code verbatim.`,
		'Never use :global(...) !important in a page to patch a child component built in the same run; edit the owning child component directly.',
		'Do NOT loosen or remove any required binding, route, or design section—fix the actual layout, CSS, sizing, overflow, or state rendering.',
		coordinatorBlock,
		`Exact browser / eye-review findings (latest):\n${brief.findings}`,
		historyBlock,
		brief.previousCode
			? `Previous ui-part-code to repair (data only):\n${brief.previousCode.slice(0, 24000)}`
			: ''
	]
		.filter(Boolean)
		.join('\n');
}

export function isVisualRepairTriggerStep(stepId: string): stepId is UiVisualRepairTriggerStep {
	return stepId === 'test-part-and-eye-review' || stepId === 'run-test-factory';
}

export async function runUiVisualRepairLoop(input: {
	triggerStep: UiVisualRepairTriggerStep;
	initialError: string;
	coordinatorFindings?: string;
	bag: Record<string, unknown>;
	runStep: (stepId: string) => Promise<{ failed: boolean; error?: string }>;
}): Promise<{ recovered: boolean; rounds: UiVisualRepairRound[]; lastError?: string }> {
	const rounds: UiVisualRepairRound[] = [];
	let currentError = input.initialError;
	const retryTransportIfNeeded = async (
		err: string,
		roundNum: number
	): Promise<{ resolved: boolean; recovered?: boolean; error: string }> => {
		if (DETERMINISTIC_STOP_RE.test(err)) {
			delete input.bag._uiVisualRepair;
			return { resolved: true, recovered: false, error: err };
		}
		let latest = err;
		for (let attempt = 1; attempt <= MAX_TRANSPORT_RETRIES; attempt += 1) {
			if (DETERMINISTIC_STOP_RE.test(latest)) {
				delete input.bag._uiVisualRepair;
				return { resolved: true, recovered: false, error: latest };
			}
			const c = classifyVisualRepairFailure(latest);
			if (c.kind !== 'transport-retry') return { resolved: false, error: latest };
			const retry = await input.runStep(input.triggerStep);
			rounds.push({
				round: roundNum === 0 ? 1 : roundNum,
				triggerStep: input.triggerStep,
				kind: 'transport-retry',
				failingPart: c.failingPart,
				reason: c.findings.slice(0, 300),
				outcome: retry.failed ? 'failed' : 'passed'
			});
			if (!retry.failed) {
				delete input.bag._uiVisualRepair;
				return { resolved: true, recovered: true, error: latest };
			}
			latest = retry.error ?? latest;
		}
		const finalClass = classifyVisualRepairFailure(latest);
		if (finalClass.kind === 'transport-retry') {
			delete input.bag._uiVisualRepair;
			return { resolved: true, recovered: false, error: latest };
		}
		return { resolved: false, error: latest };
	};

	const initialTransport = await retryTransportIfNeeded(currentError, 0);
	if (initialTransport.resolved) {
		return initialTransport.recovered
			? { recovered: true, rounds }
			: { recovered: false, rounds, lastError: initialTransport.error };
	}
	currentError = initialTransport.error;

	const replaySteps =
		input.triggerStep === 'run-test-factory'
			? ['code-part', 'run-module-unit-tests', 'test-part-and-eye-review', 'land-wave', 'run-test-factory']
			: ['code-part', 'run-module-unit-tests', 'test-part-and-eye-review'];

	const seenFindings: Array<{ round: number; findings: string; fingerprint: string }> = [];

	for (let round = 1; round <= MAX_VISUAL_REPAIR_ROUNDS; round++) {
		const classified = classifyVisualRepairFailure(currentError);

		const currentFp = findingFingerprint(classified.findings);
		const priorFindings = seenFindings.map(({ round: r, findings }) => ({ round: r, findings }));
		seenFindings.push({ round: round - 1, findings: classified.findings, fingerprint: currentFp });

		const isLastRound = round === MAX_VISUAL_REPAIR_ROUNDS;
		const effort: 'medium' | 'high' = isLastRound ? 'high' : 'medium';
		const previousCode = typeof input.bag['ui-part-code'] === 'string' ? input.bag['ui-part-code'] : '';
		const ownerParts = resolveFailingOwnerParts(classified.findings, classified.failingPart, previousCode);
		const failingPart = ownerParts[0] ?? classified.failingPart;
		const brief: UiVisualRepairBrief = {
			round,
			triggerStep: input.triggerStep,
			failingPart,
			...(ownerParts.length ? { failingParts: ownerParts } : {}),
			...(input.coordinatorFindings ? { coordinatorFindings: input.coordinatorFindings } : {}),
			findings: classified.findings,
			...(priorFindings.length ? { priorFindings } : {}),
			previousCode,
			effort,
			...(isLastRound ? { preferFallbackModel: true } : {})
		};
		input.bag._uiVisualRepair = brief;

		let roundFailed = false;
		let roundError: string | undefined;
		for (const stepId of replaySteps) {
			const stepRes = await input.runStep(stepId);
			if (stepRes.failed) {
				roundFailed = true;
				roundError = stepRes.error ?? `${stepId} failed`;
				break;
			}
			if (stepId === 'code-part' && input.coordinatorFindings) {
				const newCode = typeof input.bag['ui-part-code'] === 'string' ? input.bag['ui-part-code'] : '';
				const literalIssues = checkCoordinatorForbiddenLiterals(input.coordinatorFindings, newCode);
				if (literalIssues.length) {
					roundFailed = true;
					roundError = literalIssues.join(' ; ');
					break;
				}
			}
		}

		rounds.push({
			round,
			triggerStep: input.triggerStep,
			kind: 'visual-repair',
			failingPart,
			reason: classified.findings.slice(0, 300),
			...(roundFailed && roundError ? { resultError: extractVisualFindings(roundError).slice(0, 300) } : {}),
			effort,
			outcome: roundFailed ? 'failed' : 'passed'
		});

		if (!roundFailed) {
			delete input.bag._uiVisualRepair;
			return { recovered: true, rounds };
		}
		currentError = roundError ?? currentError;
		const midTransport = await retryTransportIfNeeded(currentError, round);
		if (midTransport.resolved) {
			return midTransport.recovered
				? { recovered: true, rounds }
				: { recovered: false, rounds, lastError: midTransport.error };
		}
		currentError = midTransport.error;

		const nextClassified = classifyVisualRepairFailure(currentError);
		if (nextClassified.kind === 'visual-repair') {
			const nextFp = findingFingerprint(nextClassified.findings);
			const prevSame = seenFindings.find(
				(entry, idx) => entry.fingerprint === nextFp && idx < seenFindings.length - 1
			);
			const between = prevSame ? seenFindings[seenFindings.length - 1] : undefined;
			if (prevSame && between && between.fingerprint !== nextFp) {
				const contradiction = `Contradicting findings across repair rounds: round ${prevSame.round} (${prevSame.findings.slice(0, 160)}) was fixed in round ${between.round} (${between.findings.slice(0, 160)}) but returned after round ${round} (${nextClassified.findings.slice(0, 160)}); stopping instead of burning remaining rounds.`;
				rounds[rounds.length - 1] = { ...rounds[rounds.length - 1], reason: contradiction.slice(0, 300) };
				delete input.bag._uiVisualRepair;
				return { recovered: false, rounds, lastError: contradiction };
			}
		}
	}

	delete input.bag._uiVisualRepair;
	return { recovered: false, rounds, lastError: currentError };
}
