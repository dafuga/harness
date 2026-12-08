// @harness-uid u_kw7hf3onif
import type { DesignProblem } from './designSelfCheck.types';

export type FeedbackBoard = 'Desktop' | 'Tablet' | 'Phone';

export interface FeedbackRequirement {
	id: string;
	text: string;
	artboards: FeedbackBoard[];
}

export interface FeedbackCheckVerdict {
	id: string;
	met: boolean;
	artboards?: FeedbackBoard[];
	artboard?: FeedbackBoard;
	theme?: 'light' | 'dark' | 'both';
	evidence: string;
}

const allBoards: FeedbackBoard[] = ['Desktop', 'Tablet', 'Phone'];
const maxRequirements = 12;

function cleanPoint(raw: string): string {
	return raw.trim().replace(/^[;,\s]+|[;,\s]+$/g, '');
}

function splitParenNumbered(text: string): string[] | undefined {
	const matches = [...text.matchAll(/(?:^|[\s:;.-])\(\d+\)\s+/g)];
	if (matches.length < 2) return undefined;
	return matches
		.map((m, i) => {
			const start = (m.index ?? 0) + m[0].length;
			const end = i + 1 < matches.length ? (matches[i + 1].index ?? text.length) : text.length;
			return cleanPoint(text.slice(start, end));
		})
		.filter(Boolean);
}

function splitLinesOrBullets(text: string): string[] | undefined {
	const lines = text
		.split(/\r?\n+/)
		.map((l) => l.trim())
		.filter(Boolean);
	if (lines.length < 2) return undefined;
	return lines
		.map((l) => cleanPoint(l.replace(/^(?:\d+[.)]|[-*•])\s+/, '')))
		.filter(Boolean);
}

function splitSemicolonsOrSentences(text: string): string[] {
	const semi = text.split(/\s*;\s*/).map(cleanPoint).filter(Boolean);
	if (semi.length >= 2 && semi.every((s) => s.length >= 10)) return semi;
	const sent = text.split(/(?<=[.!?])\s+/).map(cleanPoint).filter(Boolean);
	if (sent.length >= 2 && sent.every((s) => s.length >= 10)) return sent;
	return [cleanPoint(text)].filter(Boolean);
}

function inferArtboards(point: string): FeedbackBoard[] {
	if (/\b(?:all\s+sizes?|every\s+size|across\s+(?:all\s+)?(?:sizes|viewports|boards))\b/i.test(point))
		return [...allBoards];
	const found: FeedbackBoard[] = [];
	if (/\bdesktop\b/i.test(point)) found.push('Desktop');
	if (/\btablet\b/i.test(point)) found.push('Tablet');
	if (/\b(?:phone|mobile)\b/i.test(point)) found.push('Phone');
	return found.length ? found : [...allBoards];
}

/**
 * Parse written redraw feedback into explicit numbered self-check requirements (`F1`, `F2`, ...).
 * @pure
 */
export function parseFeedbackRequirements(feedback?: string): FeedbackRequirement[] {
	const trimmed = feedback?.trim();
	if (!trimmed) return [];
	const raw =
		splitParenNumbered(trimmed) ??
		splitLinesOrBullets(trimmed) ??
		splitSemicolonsOrSentences(trimmed);
	const capped =
		raw.length <= maxRequirements
			? raw
			: [...raw.slice(0, maxRequirements - 1), raw.slice(maxRequirements - 1).join('; ')];
	return capped.map((text, i) => ({
		id: `F${i + 1}`,
		text,
		artboards: inferArtboards(text)
	}));
}

/** Whether the feedback mentions dark theme or theme polarity so dark renders should also be checked. */
export function feedbackMentionsDark(feedback?: string): boolean {
	return Boolean(feedback && /\b(?:dark|theme|polarity)\b/i.test(feedback));
}

/** Format explicit written feedback requirements for the self-check review prompt. */
export function feedbackPromptBlock(requirements: FeedbackRequirement[]): string {
	if (!requirements.length) return '';
	const list = requirements.map((r) => `- ${r.id}: ${r.text}`).join('\n');
	return [
		'Written feedback requirements (MANDATORY — this is a redraw; evaluate EVERY requirement below against the attached renders and return one feedbackChecks entry for EVERY listed ID):',
		list,
		'For each requirement ID above, return { id, met, artboards, evidence } in feedbackChecks. Set met: true ONLY when the attached renders clearly and completely satisfy that requirement; set met: false when unmet, partially met, or regressed, and list every affected artboard in artboards with concrete visual evidence.'
	].join('\n');
}

function resolveBoards(
	wanted: FeedbackBoard[] | undefined,
	single: FeedbackBoard | undefined,
	fallback: string[],
	available: Set<string>
): string[] {
	let raw: FeedbackBoard[] = [];
	if (wanted?.length) raw = wanted;
	else if (single) raw = [single];
	const chosen = raw.filter((b) => available.has(b));
	return chosen.length ? chosen : fallback;
}

function indexVerdicts(verdicts: FeedbackCheckVerdict[] | undefined) {
	const byId = new Map<string, FeedbackCheckVerdict[]>();
	for (const v of verdicts ?? []) {
		const key = v.id.trim().toUpperCase();
		const list = byId.get(key) ?? [];
		list.push(v);
		byId.set(key, list);
	}
	return byId;
}

function problemsForRequirement(
	req: FeedbackRequirement,
	matched: FeedbackCheckVerdict[],
	availableBoards: string[],
	available: Set<string>
): DesignProblem[] {
	const fallback = req.artboards.filter((b) => available.has(b));
	const targetBoards = fallback.length ? fallback : availableBoards;
	if (!matched.length)
		return targetBoards.map((artboard) => ({
			artboard,
			problem: `Feedback requirement ${req.id} was not verified by self-check: ${req.text}`
		}));
	return matched
		.filter((item) => !item.met)
		.flatMap((v) => {
			const boards = resolveBoards(v.artboards, v.artboard, targetBoards, available);
			const theme = v.theme && v.theme !== 'both' ? v.theme : undefined;
			return boards.map((artboard) => ({
				artboard,
				...(theme ? { theme } : {}),
				problem: `Unmet feedback requirement ${req.id} (${req.text}): ${v.evidence}`
			}));
		});
}

/**
 * Turn structured feedback check verdicts into self-check problems. Fails when any requirement is
 * marked `met: false` or omitted from `feedbackChecks`.
 * @pure
 */
export function feedbackCheckProblems(
	requirements: FeedbackRequirement[],
	verdicts: FeedbackCheckVerdict[] | undefined,
	availableBoards: string[]
): DesignProblem[] {
	if (!requirements.length) return [];
	const available = new Set(availableBoards);
	const byId = indexVerdicts(verdicts);
	return requirements.flatMap((req) =>
		problemsForRequirement(req, byId.get(req.id.toUpperCase()) ?? [], availableBoards, available)
	);
}
