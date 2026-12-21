// @harness-uid u_kw7hf3onif
import { phase } from '../../../utils/development-tooling/buildTiming';
import { existsSync, mkdirSync } from 'node:fs';
import { request as httpRequest } from 'node:http';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { compile } from 'svelte/compiler';
import { z } from 'zod';
import { loadChromium } from '../../../services/planning-collaboration/design-canvas-service/loadChromium';
import { renderCandidateOnBrowser } from '../../../../packages/hub/tests/units/renderCandidate';
import type {
	CandidateRenderJob,
	CandidateRenderResult
} from '../../../../scripts/shared-checks/checkUnitCandidate';
import { hubStyles } from './factoryUiHubCss';
import { uiPartMount } from './factoryRunUiFixtureMount';
import { partDocumentHtml } from './factoryRunUiReferenceCompare';
import { uiRuntime } from './factoryRunUiRuntime';
import type {
	DesignMatchCapturedShot,
	DesignMatchRenderResult
} from './factoryRunUiDesignDiff.types';
import type { PartReferenceCropLink } from '../../planning-collaboration/design-command/prototypeReferenceCrops.types';

const candidateFilesSchema = z.object({
	files: z.array(z.object({ path: z.string().min(1), content: z.string().min(1) })).min(1)
});

export function resolveWarmPoolSocket(root: string): string | undefined {
	const local = resolve(root, 'packages/hub/.cache/unit-pool.sock');
	if (existsSync(local)) return local;
	const shared = resolve(
		homedir(),
		'.local/state/harness/test-units/main/packages/hub/.cache/unit-pool.sock'
	);
	return existsSync(shared) ? shared : undefined;
}

function sendCandidateToPool(
	socketPath: string,
	payload: Omit<CandidateRenderJob, 'kind' | 'id'>
): Promise<CandidateRenderResult> {
	return new Promise((done, fail) => {
		const body = JSON.stringify(payload);
		const req = httpRequest(
			{
				socketPath,
				path: '/render-candidate',
				method: 'POST',
				headers: {
					'content-type': 'application/json',
					'content-length': Buffer.byteLength(body)
				}
			},
			(res) => {
				let text = '';
				res.setEncoding('utf8');
				res.on('data', (chunk) => {
					text += chunk;
				});
				res.on('end', () => {
					try {
						const parsed = JSON.parse(text) as CandidateRenderResult;
						if (res.statusCode === 200 && parsed.shots) done(parsed);
						else fail(new Error(parsed.error ?? (text || 'Warm pool candidate render failed')));
					} catch {
						fail(new Error(text || 'Invalid warm pool response'));
					}
				});
			}
		);
		req.setTimeout(90_000, () => req.destroy(new Error('Warm pool candidate render timeout')));
		req.on('error', fail);
		req.end(body);
	});
}

async function compileCandidateBundle(input: {
	root: string;
	part: string;
	target: string;
	uiPartCode: string;
	outDir: string;
	bag: Record<string, unknown>;
}): Promise<Array<[string, string]>> {
	const parsed = candidateFilesSchema.parse(JSON.parse(input.uiPartCode));
	const modules = new Map<string, string>();
	for (const file of parsed.files) {
		const compiled = compile(file.content, {
			filename: file.path,
			modernAst: true,
			css: 'injected'
		});
		modules.set('/' + file.path, compiled.js.code);
	}
	const selected = parsed.files.find((f) => f.path === input.target) ?? parsed.files[0];
	const renderDir = join(input.outDir, 'design-match-runtime');
	mkdirSync(renderDir, { recursive: true });
	const hasPinnedPlan = Boolean(input.bag.planCommit && input.bag.planPath && input.bag.planSha256);
	const styles = hasPinnedPlan
		? hubStyles(input.root, input.bag, { part: input.part, target: selected.path })
		: undefined;
	const mounted = await uiPartMount(
		input.bag,
		selected.path,
		selected.content,
		Boolean(styles?.slot)
	);
	const imports = await uiRuntime(renderDir, modules);
	modules.set('/', partDocumentHtml(imports, styles));
	modules.set('/mount.js', mounted.entry);
	return [...modules.entries()];
}

function toCapturedShots(result: CandidateRenderResult): DesignMatchCapturedShot[] {
	return (result.shots ?? []).map((shot) => ({
		cropId: shot.cropId,
		state: shot.state,
		viewport: shot.viewport,
		width: shot.width,
		height: shot.height,
		bytes: Buffer.from(shot.bytes, 'base64'),
		domTexts: shot.domTexts
	}));
}

function cropKind(cropId: string, bag: Record<string, unknown>): 'page' | 'component' {
	if (cropId.startsWith('page-')) return 'page';
	if (cropId.startsWith('component-')) return 'component';
	return bag.kind === 'component' ? 'component' : 'page';
}

/**
 * Persistent browser fallback reused across all design-match rounds when no warm test pool
 * socket is running. Always call `close()` in `finally`.
 */
export class LocalWarmBrowserSession {
	private browser: Awaited<ReturnType<Awaited<ReturnType<typeof loadChromium>>['launch']>> | null =
		null;

	async render(
		root: string,
		payload: Omit<CandidateRenderJob, 'kind' | 'id'>
	): Promise<DesignMatchRenderResult> {
		if (!this.browser) {
			const chromium = await loadChromium(root);
			this.browser = await phase('pool', () => chromium.launch({ chromiumSandbox: true }));
		}
		const result = await renderCandidateOnBrowser(this.browser, {
			kind: 'candidate',
			id: 'local',
			...payload
		});
		if (result.error || !result.shots) {
			throw new Error(result.error ?? 'Local browser candidate render failed');
		}
		return { shots: toCapturedShots(result), renderedVia: 'local-browser' };
	}

	async close(): Promise<void> {
		const active = this.browser;
		this.browser = null;
		if (active) await active.close().catch(() => undefined);
	}
}

/**
 * Renders a candidate UI part across all required state/viewport crops, preferring the warm
 * Harness test pool and falling back to a reusable local Playwright browser session.
 */
export async function renderCandidateOnWarmPool(
	input: {
		root: string;
		part: string;
		target: string;
		uiPartCode: string;
		referenceCrops: PartReferenceCropLink[];
		outDir: string;
		bag: Record<string, unknown>;
	},
	fallbackSession: LocalWarmBrowserSession
): Promise<DesignMatchRenderResult> {
	const modules = await compileCandidateBundle(input);
	const payload: Omit<CandidateRenderJob, 'kind' | 'id'> = {
		part: input.part,
		modules,
		crops: input.referenceCrops.map((crop) => ({
			id: crop.id,
			kind: cropKind(crop.id, input.bag),
			part: input.part,
			state: crop.state,
			viewport: crop.viewport
		}))
	};
	const socket = resolveWarmPoolSocket(input.root);
	if (socket) {
		try {
			const result = await sendCandidateToPool(socket, payload);
			return { shots: toCapturedShots(result), renderedVia: 'warm-pool' };
		} catch {
			/* Fall back to local warm session if pool does not yet support candidate renders. */
		}
	}
	return fallbackSession.render(input.root, payload);
}
