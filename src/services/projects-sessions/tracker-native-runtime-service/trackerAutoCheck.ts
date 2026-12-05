// @harness-uid u_karj5h745q
import { randomBytes, randomUUID } from 'node:crypto';
import type { TrackerItemReadRepository } from '../../../repositories/projects-sessions/TrackerItemReadRepository';
import type { TrackerItem } from '../../../repositories/projects-sessions/TrackerItemReadRepository.types';
import { trackerItemPriority } from '../../../utils/projects-sessions/trackerItemPriority';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import { trackerTaskTable } from './trackerTaskTable';

export const defaultCheckerModel = 'gemini-4-hydrogen:high';
const itemAlphabet = '0123456789abcdefghjkmnpqrstvwxyz';
const markerPrefix = 'Tracker-Auto-Check-Target: ';
const prUrlPattern = /https:\/\/github\.com\/([a-z0-9_.-]+\/[a-z0-9_.-]+)\/pull\/([1-9]\d*)/gi;

export interface AutoCheckOptions {
	now: number;
	reason?: string;
	prUrls?: readonly string[];
	modelStatusFile?: string;
	sinceMs?: number;
}

export interface AutoCheckResult {
	checkerId: string;
	created: boolean;
}

/** @pure True when an alert or final report signals work is ready for check. */
export function isReadyForCheckText(text?: string | null): boolean {
	return Boolean(text && /\bready\s+for\s+check\b/i.test(text));
}

/** @pure True when an item is itself an automated PR/code checker item. */
export function isCheckerItem(item: Pick<TrackerItem, 'title' | 'notes'>): boolean {
	return Boolean(
		(item.notes?.includes(markerPrefix) ?? false) ||
		/^\s*Check(?:\s+PR\s+#\d+)?:/i.test(item.title ?? '')
	);
}

/** Resolve the checker model from model-status rules, defaulting to Hydrogen high. */
export function resolveCheckerModel(
	store: TrackerPersistenceService,
	modelStatusFile?: string,
	now: number = Date.now()
): string {
	return trackerTaskTable(store, modelStatusFile, now)?.checker ?? defaultCheckerModel;
}

/** Extract GitHub PR URLs mentioned in an item's title, notes, and note log. */
export function extractItemPrUrls(
	item: Pick<TrackerItem, 'title' | 'notes' | 'notes_log'>
): string[] {
	const texts = [item.title, item.notes, ...item.notes_log.map((n) => n.text)].filter(
		(v): v is string => Boolean(v)
	);
	const found = new Set<string>();
	for (const text of texts) {
		prUrlPattern.lastIndex = 0;
		for (let m = prUrlPattern.exec(text); m; m = prUrlPattern.exec(text)) {
			found.add(`https://github.com/${m[1]}/pull/${m[2]}`);
		}
	}
	return [...found];
}

/** Build the strict review brief for an auto-created checker item. */
export function buildStrictReviewBrief(
	source: TrackerItem,
	{ reason, prUrls }: { reason?: string; prUrls: readonly string[] }
): string {
	const shortId = source.id.slice(0, 6);
	const lines = [
		`${markerPrefix}${source.id}`,
		`Source item: ${source.id} (${source.title ?? 'untitled'})`,
		`Inspect source details with \`tracker show ${shortId}\`.`
	];
	if (prUrls.length) lines.push(`Pull request(s): ${prUrls.join(', ')}`);
	if (reason) lines.push(`Trigger: ${reason.trim()}`);
	lines.push(
		'',
		'## Strict Review Checklist',
		'- Inspect the actual PR diff, branch commits, and every acceptance criterion (do not trust claims without reading code and test output).',
		'- Verify red/green test discipline, edge cases, error handling, contracts/audit limits, and that required tests/typecheck/lint ran and passed on the exact PR head.',
		'- For UI or costly external APIs, verify fresh screenshots or mock-mode evidence.',
		'- Record a clear PASS or FAIL verdict: on FAIL, list every defect with exact file/line references and alert for fix/takeover; on PASS, record the verified SHA and checks run, then run `tracker done`.',
		'- Respect frozen main / landing rules; do not land without authorization.'
	);
	return lines.join('\n');
}

/** Find an active checker (or one already covering the PR/activity window) for a source item. */
export function findExistingChecker(
	store: TrackerPersistenceService,
	sourceItemId: string,
	prUrls: readonly string[] = [],
	sinceMs?: number
): { id: string; status: string; created_at: string | null } | undefined {
	const rows = store.database
		.prepare(
			`SELECT id, status, created_at, notes FROM items
		WHERE deleted = 0 AND id <> ? AND status IN ('open','in_progress','blocked','done')`
		)
		.all(sourceItemId) as {
		id: string;
		status: string;
		created_at: string | null;
		notes: string | null;
	}[];
	return rows.find((row) => {
		if (!row.notes?.includes(markerPrefix)) return false;
		const matchesTarget =
			row.notes.includes(`${markerPrefix}${sourceItemId}`) ||
			prUrls.some((url) => row.notes?.includes(url));
		if (!matchesTarget) return false;
		if (row.status !== 'done') return true;
		if (sinceMs === undefined) return false;
		const createdAt = row.created_at ? Date.parse(row.created_at) : NaN;
		return Number.isFinite(createdAt) && createdAt >= sinceMs;
	});
}

/** Create and auto-launch a checker item for a source item unless an eligible checker already exists. */
export function ensureAutoCheckerItem(
	store: TrackerPersistenceService,
	items: TrackerItemReadRepository,
	sourceItemId: string,
	options: AutoCheckOptions
): AutoCheckResult | undefined {
	const source = readSourceItem(items, sourceItemId);
	if (!source || source.deleted || isCheckerItem(source)) return undefined;
	const prUrls = [...new Set([...extractItemPrUrls(source), ...(options.prUrls ?? [])])];
	const existing = findExistingChecker(store, source.id, prUrls, options.sinceMs);
	if (existing) return { checkerId: existing.id, created: false };
	return createCheckerItem(store, source, prUrls, options);
}

function readSourceItem(items: TrackerItemReadRepository, sourceItemId: string) {
	try {
		return items.getStored(sourceItemId);
	} catch {
		return undefined;
	}
}

function checkerFields(
	source: TrackerItem,
	prUrls: readonly string[],
	model: string,
	reason?: string
) {
	const prTag = firstPrNumber(prUrls);
	const rawTitle = prTag ? `Check PR #${prTag}` : 'Check';
	const target = source.repo && source.computer ? source.computer : 'auto';
	return {
		title: `${rawTitle}: ${source.title ?? source.id}`.slice(0, 200),
		kind: 'task',
		status: 'open',
		priority: trackerItemPriority(source.priority, 'normal'),
		project: source.project ?? null,
		agent: source.agent ?? null,
		repo: source.repo ?? null,
		owner: source.owner ?? 'Chief of Staff',
		parent: source.parent ?? null,
		model,
		explicit_model: model,
		notes: buildStrictReviewBrief(source, { reason, prUrls }),
		auto: randomUUID(),
		launch_source: 'automatic',
		computer: target,
		launch_target: target
	};
}

function createCheckerItem(
	store: TrackerPersistenceService,
	source: TrackerItem,
	prUrls: readonly string[],
	options: AutoCheckOptions
): AutoCheckResult {
	const model = resolveCheckerModel(store, options.modelStatusFile, options.now);
	const checkerId = Array.from(randomBytes(10), (b) => itemAlphabet[b & 31]).join('');
	store.appendLocal({
		itemId: checkerId,
		actor: 'Tracker',
		fields: checkerFields(source, prUrls, model, options.reason)
	});
	store.appendLocal({
		itemId: source.id,
		actor: 'Tracker',
		fields: { 'note+': `Auto-check created checker ${checkerId} (${model})` }
	});
	return { checkerId, created: true };
}

function firstPrNumber(prUrls: readonly string[]): string | undefined {
	for (const url of prUrls) {
		const match = /\/pull\/([1-9]\d*)$/i.exec(url);
		if (match) return match[1];
	}
	return undefined;
}
