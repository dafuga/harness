import { expect, test, vi, afterEach } from 'vitest';
import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { VideoCaptureService } from '../../../src/services/verification-evidence/VideoCaptureService';
import { withTempRepo } from '../../support/temporary';
import { videoCaptureFixture, captureDeclaration } from '../../support/videoCaptureFixture';
import { assertCaptureLifecycle } from '../../support/videoCaptureLifecycle';
import { VideoEvidenceService } from '../../../src/services/verification-evidence/VideoEvidenceService';
import { captureReviewFlag } from '../../support/videoCaptureFlags';
import { assertRealVideoCapture } from '../../support/videoCaptureReal';
import { measureWorkload } from '../../support/measureWorkload';
import { assertDurableVideoReceipt } from '../../support/videoCaptureReceipt';
import * as captureScript from '../../../src/services/verification-evidence/video-capture-service/captureScript';

afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllEnvs();
});

function withSimulatedCapture<T>(run: Parameters<typeof withTempRepo<T>>[0]): Promise<T> {
	// These cases inject a fake recorder and browser. The real gate has its own case.
	vi.spyOn(captureScript, 'recordingAllowed').mockImplementation(() => {});
	return withTempRepo(run);
}

test('VideoCaptureService runs', () => {
	expect(new VideoCaptureService().run()).toBe('video-capture');
});

test.skipIf(process.platform !== 'darwin' || Boolean(process.env.CI))(
	'capture orchestration archives actual native assertion events and observed checkpoints',
	async () => {
		expect(typeof new VideoCaptureService().record).toBe('function');
		await measureWorkload(
			'service.verification-evidence-video-capture',
			'native-archive-capture',
			() => withTempRepo(assertRealVideoCapture)
		);
	},
	30_000
);

test('capture orchestration retains original clips without creating warm browser work', async () => {
	expect(typeof new VideoCaptureService().record).toBe('function');
	await expect(
		measureWorkload(
			'service.verification-evidence-video-capture',
			'cold-warm-input-lifecycle',
			() => withSimulatedCapture(assertCaptureLifecycle)
		)
	).resolves.toEqual({ registered: ['component.player'], aliases: 2 });
}, 30_000);

test('capture orchestration refuses unbound recording before scripts or browser creation', async () => {
	expect(typeof new VideoCaptureService().record).toBe('function');
	await withTempRepo(async (repo) => {
		const f = await videoCaptureFixture(repo);
		vi.stubEnv('CI', undefined);
		for (const patch of [
			{ recordingAuthorization: undefined },
			{ env: {} },
			{ env: { CI: '1', HARNESS_VIDEO_RECORD_TASK: 'video-build-20261115' } }
		])
			await expect(f.service.record({ ...f.options(), ...patch })).rejects.toThrow(
				/not authorized/
			);
		vi.stubEnv('CI', '1');
		await expect(f.service.record(f.options())).rejects.toThrow(/not authorized/);
		expect(f.native.browserFactory).not.toHaveBeenCalled();
		expect(f.native.loadScript).not.toHaveBeenCalled();
	});
});

test('pending frame feedback forces an explicit owning acknowledgement before browser work', async () => {
	expect(typeof new VideoCaptureService().record).toBe('function');
	await withSimulatedCapture(async (repo) => {
		const f = await videoCaptureFixture(repo),
			cold = await f.service.record(f.options());
		f.publish(cold);
		const flag = await captureReviewFlag(f, cold);
		const plan = await f.service.plan(f.options());
		expect(plan.record.map((slot) => slot.clipId)).toEqual(['first']);
		await expect(f.service.record(f.options())).rejects.toThrow(/explicitly address/);
		expect(f.native.browserFactory).toHaveBeenCalledTimes(1);
		const script = await f.native.loadScript({} as never);
		await expect(
			f.service.record({
				...f.options(),
				loadScript: async () => ({ ...script, addressedFlags: [flag.id, '0'.repeat(64)] })
			})
		).rejects.toThrow(/unknown|wrong-owner/);
		const replaced = await f.service.record({
			...f.options(),
			loadScript: async (input) => {
				expect(input.pendingFlags).toEqual([
					{ id: flag.id, note: 'Read this actual frame before replacement' }
				]);
				return { ...script, addressedFlags: [flag.id] };
			}
		});
		expect(replaced.recorded.map((slot) => slot.clipId)).toEqual(['first']);
		expect(
			replaced.captures.find((c) => c.video!.clipId === 'first')!.video!.addressedFlags
		).toEqual([flag.id]);
	});
}, 30_000);

test('capture orchestration observes configured boundary signatures and preserves failed raw data', async () => {
	expect(typeof new VideoCaptureService().record).toBe('function');
	await withSimulatedCapture(async (repo) => {
		const f = await videoCaptureFixture(repo),
			options = f.options();
		const declaration = globalThis.structuredClone(captureDeclaration);
		Object.assign(declaration.clips[0], {
			checkpoints: [
				{ viewport: 'desktop', entrySignature: 'a'.repeat(64), exitSignature: 'b'.repeat(64) }
			]
		});
		await expect(f.service.record({ ...options, declaration })).rejects.toThrow(/callback/);
		expect(f.native.browserFactory).not.toHaveBeenCalled();
		const script = await f.native.loadScript({} as never);
		let calls = 0;
		const checkpoint = vi.fn(async () => (++calls === 1 ? 'a' : 'b').repeat(64));
		const result = await f.service.record({
			...f.options(),
			declaration,
			loadScript: async () => ({ ...script, checkpoint })
		});
		expect(result.captures[0].video).toMatchObject({
			entrySignature: 'a'.repeat(64),
			exitSignature: 'b'.repeat(64)
		});
		expect(checkpoint).toHaveBeenCalledTimes(4);
		await expect(
			f.service.record({
				...f.options(),
				declaration,
				loadScript: async () => ({ ...script, checkpoint: async () => 'c'.repeat(64) })
			})
		).rejects.toThrow(/entry.*checkpoint/);
		expect(result.raw.every((raw) => existsSync(join(raw.directory, 'raw')))).toBe(true);
	});
}, 30_000);

test('capture orchestration cleans owned raw only after an attached matching receipt', async () => {
	expect(typeof new VideoCaptureService().record).toBe('function');
	await expect(withSimulatedCapture(assertDurableVideoReceipt)).resolves.toEqual({
		addressedFlags: [expect.stringMatching(/^[a-f0-9-]{36}$/)],
		record: expect.stringMatching(/^[a-f0-9]{64}$/)
	});
	// Two recordings, two attachments and their ffmpeg and Git children: a busy host needs longer.
}, 60_000);

test('capture orchestration re-records a corrupt sibling and bypasses old native cache for uncertain inputs', async () => {
	expect(typeof new VideoCaptureService().record).toBe('function');
	await withSimulatedCapture(async (repo) => {
		const f = await videoCaptureFixture(repo),
			cold = await f.service.record(f.options());
		f.publish(cold);
		f.references.resolve.mockImplementationOnce(async () => {
			throw new Error('missing selected object');
		});
		const repaired = await f.service.record(f.options());
		expect(repaired.recorded.map((s) => s.clipId)).toEqual(['first']);
		expect(repaired.reused.map((s) => s.clipId)).toEqual(['second']);
		writeFileSync(
			join(repo.root, 'src/player.ts'),
			'// @harness-uid u_abcdefghij\nimport(variable);'
		);
		f.commit();
		const unknown = await f.service.record(f.options());
		f.publish(unknown);
		const options = f.options();
		const slots = new VideoEvidenceService(repo.root)
			.plan(captureDeclaration)
			.record.map((slot) => ({
				unit: slot.unit,
				clipId: slot.clipId,
				viewport: slot.viewport,
				inputHash: slot.inputHash,
				reasons: ['recording required: unresolved dynamic input']
			}));
		options.env!.HARNESS_VIDEO_CAPTURE_CONTEXT = JSON.stringify({
			schemaVersion: 1,
			repository: repo.root,
			pinned: { evidence: null, notes: null },
			snapshot: repo.root,
			source: options.source,
			slots
		});
		const again = await f.service.record(options);
		expect(again.recorded).toHaveLength(2);
		expect(new Set(f.native.cacheRoots).size).toBe(f.native.cacheRoots.length);
	});
}, 30_000);
