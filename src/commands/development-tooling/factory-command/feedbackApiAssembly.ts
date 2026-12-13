// @harness-uid u_kw7hf3onif
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { format, resolveConfig } from 'prettier';
import { ExpectedCliError } from '../../../core/errors';
import {
	FEEDBACK_CLIENT_PATH,
	FEEDBACK_STEP_REL_PATH,
	feedbackApiClientSource
} from './feedbackApiClientSource';

export const FEEDBACK_SERVER_DIR = 'packages/hub/src/routes/api/feedback';
export const FEEDBACK_SERVER_ROUTE = `${FEEDBACK_SERVER_DIR}/+server.ts`;

const FEEDBACK_FACTORY = 'SubmitFeedback';
const FEEDBACK_STEP = 'submit-feedback';
const FEEDBACK_FACTORY_DEF = 'designs/factories/SubmitFeedback/factory.json';
const tsMarker = '// @harness-generated feedback-api-v1';

export type FeedbackApiAssemblyStatus = 'ready' | 'client-ready-server-missing' | 'blocked';
export type FeedbackServerStatus = 'valid' | 'missing' | 'invalid';

export interface FeedbackServerValidation {
	status: FeedbackServerStatus;
	issues: string[];
}

export interface FeedbackApiAssembly {
	status: FeedbackApiAssemblyStatus;
	serverStatus: FeedbackServerStatus;
	files: string[];
	reason?: string;
	serverIssues?: string[];
}

export function isFeedbackApiFactory(name: string): boolean {
	return name === FEEDBACK_FACTORY;
}

function readFeedbackServerSources(root: string): { route: string; combined: string } {
	const dir = resolve(root, FEEDBACK_SERVER_DIR);
	const route = readFileSync(resolve(root, FEEDBACK_SERVER_ROUTE), 'utf8');
	const entries = readdirSync(dir)
		.filter((name) => name.endsWith('.ts') && !name.endsWith('.test.ts') && !name.endsWith('.spec.ts'))
		.sort();
	const combined = entries.map((name) => readFileSync(join(dir, name), 'utf8')).join('\n');
	return { route, combined };
}

const SERVER_CONTRACT_CHECKS: readonly (readonly [RegExp, string])[] = [
	[/['"]\/api\/feedback['"]/, 'Server must bind exact /api/feedback route path'],
	[/\b(?:overviewSessions|sessions\s*\.\s*resolve)\b/, 'Server must resolve signed-in Hub session'],
	[/['"]browser['"]/, 'Server must enforce browser session kind'],
	[/['"]projects['"]/, 'Server must enforce projects session resource'],
	[/\b401\b/, 'Server must reject unauthenticated requests with 401'],
	[/\b403\b/, 'Server must reject unauthorized sessions with 403'],
	[/data:image\/png;base64,/, 'Server must validate PNG data URL screenshots'],
	[/\bscreenshot\b/, 'Server must validate screenshot field'],
	[/\bnote\b/, 'Server must validate note field'],
	[/\bpath\b/, 'Server must validate path field'],
	[/\bisPathnameOnly\b|\bPATHNAME_PATTERN\b/, 'Server must enforce pathname-only path validation'],
	[/\bok\s*:\s*true\b/, 'Server must return ok: true in success receipt'],
	[/\battachment\b/, 'Server must return attachment summary in success receipt'],
	[/\bkind\s*:\s*['"]doc['"]/, "Server attachment summary must declare kind: 'doc'"],
	[/\bstatus\s*:\s*['"](?:created|queued)['"]/, "Server must return status 'created' or 'queued'"]
];

/** Validate the real POST /api/feedback server route without fabricating or modifying it. */
export function validateFeedbackServerContract(root: string): FeedbackServerValidation {
	if (!existsSync(resolve(root, FEEDBACK_SERVER_ROUTE))) {
		return {
			status: 'missing',
			issues: [`Missing POST /api/feedback server route: ${FEEDBACK_SERVER_ROUTE}`]
		};
	}
	const { route, combined } = readFeedbackServerSources(root);
	const issues: string[] = [];
	if (!/\bexport\s+(?:const|async\s+function|function)\s+POST\b/.test(route)) {
		issues.push(`${FEEDBACK_SERVER_ROUTE} must export a POST handler`);
	}
	for (const [pattern, message] of SERVER_CONTRACT_CHECKS) {
		if (!pattern.test(combined)) issues.push(message);
	}
	return issues.length ? { status: 'invalid', issues } : { status: 'valid', issues: [] };
}

function verifyFeedbackFactoryDef(root: string): string | undefined {
	const defPath = resolve(root, FEEDBACK_FACTORY_DEF);
	if (!existsSync(defPath)) return undefined;
	try {
		const raw = JSON.parse(readFileSync(defPath, 'utf8')) as {
			name?: unknown;
			steps?: Array<{ id?: unknown; inputs?: unknown; outputs?: unknown }>;
		};
		if (raw.name !== FEEDBACK_FACTORY) return `Expected ${FEEDBACK_FACTORY} factory definition`;
		const step = raw.steps?.find((entry) => entry.id === FEEDBACK_STEP);
		const inputs = Array.isArray(step?.inputs) ? step.inputs : [];
		const outputs = Array.isArray(step?.outputs) ? step.outputs : [];
		const hasInputs = ['screenshot', 'note', 'path'].every((key) => inputs.includes(key));
		if (!step || !hasInputs || !outputs.includes('request')) {
			return `${FEEDBACK_FACTORY}.${FEEDBACK_STEP} definition must declare screenshot, note, path inputs and request output`;
		}
		return undefined;
	} catch {
		return `Invalid ${FEEDBACK_FACTORY_DEF} JSON`;
	}
}

function verifyFeedbackStep(root: string): string | undefined {
	const modPath = join(root, FEEDBACK_STEP_REL_PATH);
	if (!existsSync(modPath)) {
		return `Missing built feedback operation: ${FEEDBACK_FACTORY}.${FEEDBACK_STEP}`;
	}
	const defIssue = verifyFeedbackFactoryDef(root);
	if (defIssue) return defIssue;
	const source = readFileSync(modPath, 'utf8');
	if (!/\bexport\s+async\s+function\s+executeSubmitFeedback\s*\(/.test(source)) {
		return `${FEEDBACK_FACTORY}.${FEEDBACK_STEP} has no expected executeSubmitFeedback entrypoint`;
	}
	if (!/\bPOST\b/.test(source) || !/['"]\/api\/feedback['"]/.test(source)) {
		return `${FEEDBACK_FACTORY}.${FEEDBACK_STEP} must produce a POST /api/feedback request`;
	}
	for (const key of ['screenshot', 'note', 'path']) {
		if (!new RegExp(`\\b${key}\\b`).test(source)) {
			return `${FEEDBACK_FACTORY}.${FEEDBACK_STEP} must handle ${key} input`;
		}
	}
	return undefined;
}

function assertGeneratedOrMissing(root: string, relPath: string): void {
	const current = resolve(root, relPath);
	if (existsSync(current) && !readFileSync(current, 'utf8').startsWith(tsMarker)) {
		throw new ExpectedCliError(`Refusing to replace ungenerated Feedback API source: ${relPath}`);
	}
}

async function writeGenerated(root: string, relPath: string, content: string): Promise<string> {
	const current = resolve(root, relPath);
	const raw = `${tsMarker}\n${content.trim()}\n`;
	const source = await format(raw, { ...((await resolveConfig(current)) ?? {}), filepath: current });
	mkdirSync(dirname(current), { recursive: true });
	writeFileSync(current, source);
	return relPath;
}

/**
 * Prepare and emit the typed signed-in POST /api/feedback browser client backed by the real
 * SubmitFeedback module. Validates any existing server route without ever fabricating server code.
 */
export async function assembleFeedbackApi(root: string): Promise<FeedbackApiAssembly> {
	const server = validateFeedbackServerContract(root);
	const stepIssue = verifyFeedbackStep(root);
	if (stepIssue) {
		return {
			status: 'blocked',
			serverStatus: server.status,
			files: [],
			reason: stepIssue,
			...(server.issues.length ? { serverIssues: server.issues } : {})
		};
	}
	if (server.status === 'invalid') {
		return {
			status: 'blocked',
			serverStatus: 'invalid',
			files: [],
			reason: `Invalid POST /api/feedback server contract: ${server.issues.join('; ')}`,
			serverIssues: server.issues
		};
	}
	assertGeneratedOrMissing(root, FEEDBACK_CLIENT_PATH);
	const file = await writeGenerated(root, FEEDBACK_CLIENT_PATH, feedbackApiClientSource(root));
	if (server.status === 'missing') {
		return {
			status: 'client-ready-server-missing',
			serverStatus: 'missing',
			files: [file],
			reason: `Generated ${FEEDBACK_CLIENT_PATH}; POST /api/feedback server route is missing at ${FEEDBACK_SERVER_ROUTE} and was not fabricated.`
		};
	}
	return { status: 'ready', serverStatus: 'valid', files: [file] };
}
