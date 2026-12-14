import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from '@playwright/test';
import { z } from 'zod';
import { scenarioManifestSchema } from '../../../../src/core/development-tooling/unitTypes';
import { VideoCaptureService } from '../../../../src/services/verification-evidence/VideoCaptureService';
import { BuildIdentityService } from '../../../../src/services/verification-evidence/BuildIdentityService';
import { browserErrorCollector } from '../../../../test/support/browserTest';
import { record as search } from './support/component-previews/platformSearchVideo';
import { record as interaction } from './support/component-previews/platformInteractionVideo';
import { record as loading } from './support/component-previews/loadingStateVideo';
import { videoPilotMeasurements } from './support/component-previews/videoPilotMeasurements';
import type { PlatformVideoSetup } from './support/component-previews/platformVideoCheckpoint.types';

const searchFixtureSchema = z.object({ mask: z.number().int().min(0).max(15), query: z.string() });
const interactionFixtureSchema = z.object({ interaction: z.enum(['hover', 'picker']) });

const contextSchema = z.object({
	schemaVersion: z.literal(1),
	repository: z.string().min(1),
	snapshot: z.string().min(1),
	source: z.object({
		commit: z.string().regex(/^[a-f0-9]{40}$/),
		tree: z.string().regex(/^[a-f0-9]{40}$/)
	}),
	pinned: z.object({ evidence: z.string().nullable(), notes: z.string().nullable() })
});
const allowed = new Set([
	'platform-search-video-pilot',
	'platform-interaction-video-pilot',
	'loading-state-video-pilot'
]);
const id = process.argv[2];
if (!allowed.has(id)) throw Error('Name one declared video pilot scenario.');
// The shared check invokes declared commands directly. Native verification always sets its mode
// and evidence context, so a missing context in that workflow still fails admission.
if (
	process.argv[3] === '--focused-platform-check' &&
	id !== 'loading-state-video-pilot' &&
	!process.env.HARNESS_VERIFY &&
	!process.env.HARNESS_EVIDENCE_DIR &&
	!process.env.HARNESS_VIDEO_CAPTURE_CONTEXT
) {
	const check = Bun.spawn(
		[
			process.execPath,
			'x',
			'--no-install',
			'playwright',
			'test',
			'--config',
			'test/entityPreviewPlaywright.ts',
			'test/entity-preview-platforms.spec.ts'
		],
		{
			cwd: join(import.meta.dirname, '..', '..'),
			env: { ...process.env, ENTITY_PREVIEW_HOME: 'output/entity-preview' },
			stdout: 'inherit',
			stderr: 'inherit'
		}
	);
	process.exit(await check.exited);
}
const context = contextSchema.parse(
	JSON.parse(process.env.HARNESS_VIDEO_CAPTURE_CONTEXT ?? 'null')
);
const scenario = scenarioManifestSchema.parse(
	JSON.parse(
		await readFile(join(context.snapshot, 'specification/scenarios', id + '.json'), 'utf8')
	)
);
if (!scenario.video) throw Error('The pilot scenario has no video declaration.');
const directory = process.env.HARNESS_EVIDENCE_DIR;
if (!directory)
	throw Error('Run the pilot through Harness verification so captures have an evidence directory.');
const home = join(context.snapshot, 'packages/reports/output/shell-fixture');
const build =
	scenario.evidence[0].build === 'reports'
		? join(context.snapshot, 'packages/reports/build')
		: home;
const compiled = await new BuildIdentityService().identify(build);
const reviewed = z
	.array(z.string().uuid())
	.max(256)
	.parse(JSON.parse(process.env.HARNESS_VIDEO_REVIEWED_FLAGS ?? '[]'));
const recording = { factories: 0, scripts: 0, contexts: 0 };
const result = await new VideoCaptureService(context.repository).record({
	snapshot: context.snapshot,
	source: context.source,
	pinned: context.pinned,
	declaration: scenario.video,
	buildId: compiled?.buildId ?? 'not-built',
	evidence: 'motion',
	directory,
	env: process.env,
	...(process.env.HARNESS_VIDEO_RECORD_TASK === 'video-build-20261115'
		? { recordingAuthorization: { task: 'video-build-20261115' } }
		: {}),
	async browserFactory() {
		recording.factories++;
		const browser = await chromium.launch({ headless: true });
		const createContext = browser.newContext.bind(browser);
		browser.newContext = async (options) => {
			recording.contexts++;
			return createContext(options);
		};
		return browser;
	},
	async loadScript({ clip, viewport, pendingFlags }) {
		recording.scripts++;
		if (pendingFlags.some((flag) => !reviewed.includes(flag.id)))
			throw Error(
				'Review each pending frame flag and provide its explicit reviewed ID before recording.'
			);
		const fixture: unknown = JSON.parse(
			await readFile(join(context.snapshot, clip.fixture), 'utf8')
		);
		const setup = {
			origin: 'http://127.0.0.1:5792',
			home,
			expectedBuild: { buildId: compiled?.buildId ?? 'not-built', revision: context.source.commit }
		};
		const script = pilotScript(clip.script.path, setup, fixture);
		return {
			...script,
			async prepare(session) {
				await script.prepare(session);
				await videoPilotMeasurements(session.page, {
					unit: clip.unit,
					clipId: clip.id,
					state: clip.state,
					viewport,
					buildId: compiled?.buildId ?? 'not-built'
				});
			},
			diagnostics: browserErrorCollector('chromium'),
			addressedFlags: pendingFlags.map((flag) => flag.id)
		};
	}
});
console.log(
	JSON.stringify({
		source: result.source,
		pinned: context.pinned,
		recording,
		recorded: result.recorded.length,
		reused: result.reused.length,
		clips: result.captures.length,
		batches: result.videoBatches.length
	})
);

function pilotScript(path: string, setup: PlatformVideoSetup, fixture: unknown) {
	if (path.endsWith('/platformSearchVideo.ts'))
		return search({ ...setup, fixture: searchFixtureSchema.parse(fixture) });
	if (path.endsWith('/platformInteractionVideo.ts'))
		return interaction({ ...setup, fixture: interactionFixtureSchema.parse(fixture) });
	if (path.endsWith('/loadingStateVideo.ts')) return loading(setup);
	throw Error('No literal pilot factory is registered for this clip.');
}
