import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { verifyUiPartProof } from '../src/commands/development-tooling/factory-command/factoryRunUiPartTransport';
import {
	runUiPartOverTransport,
	uiPartTransportInputFromBag
} from '../src/commands/development-tooling/factory-command/factoryRunUiPartLocalRunner';
import { loadUiPartRemoteStage } from '../src/commands/development-tooling/factory-command/factoryRunUiPartRemoteStage';
import {
	disposeUiPartStage,
	stageUiPartBundle
} from '../src/commands/development-tooling/factory-command/factoryRunUiPartTransportPlan';
import { digestOf, transportFixture } from './support/uiPartTransportFixture';
import { createTempDirectory } from './support/temporary';

const failed = { code: 'UI_PART_TRANSPORT_FAILED' };
let home: string;
beforeEach(async () => {
	home = await createTempDirectory('ui-part-transport-home-');
});
afterEach(() => {
	rmSync(home, { recursive: true, force: true });
});
const stageOf = () => join(home, 'harness-ui-part-transport-fake1');

const png = Buffer.from('fake-png-bytes');
const boundContext = {
	visualFixture: { visualFixtureSha256: 'e'.repeat(64), designBindingSha256: 'f'.repeat(64) },
	state: 'open',
	projectId: 'proj-alpha'
};

test('uiPartTransportInputFromBag preserves visualFixture, state, projectId and refuses host bypass', () => {
	const base = transportFixture();
	const fromRequest = uiPartTransportInputFromBag(base, {
		part: base.part,
		target: base.target,
		...boundContext
	});
	expect(fromRequest).toMatchObject(boundContext);
	const fromInputs = uiPartTransportInputFromBag(
		{ ...base, ...boundContext },
		{ part: base.part, target: base.target }
	);
	expect(fromInputs).toMatchObject(boundContext);
	expect(() =>
		uiPartTransportInputFromBag(
			{ ...base, host: 'evil.example' },
			{ part: base.part, target: base.target }
		)
	).toThrowError(expect.objectContaining(failed));
});

test('verifyUiPartProof binds visualFixture, state, projectId digests and refuses invalid values', () => {
	const input = { ...transportFixture(), ...boundContext };
	const manifest = verifyUiPartProof(input);
	expect(manifest.visualFixtureSha256).toBe(digestOf(JSON.stringify(boundContext.visualFixture)));
	expect(manifest.stateSha256).toBe(digestOf(boundContext.state));
	expect(manifest.projectIdSha256).toBe(digestOf(boundContext.projectId));

	for (const bad of [
		{ visualFixture: 'not-an-object' },
		{ visualFixture: { token: 'META_API_KEY=leak' } },
		{ state: '   ' },
		{ state: 'META_API_KEY=leak' },
		{ projectId: '' },
		{ projectId: 'Bearer abcdefghijklmno' }
	]) {
		expect(() => verifyUiPartProof({ ...transportFixture(), ...bad })).toThrowError(
			expect.objectContaining(failed)
		);
	}
});

test('stage + loadUiPartRemoteStage preserves bound context and refuses tampered digests', () => {
	const input = { ...transportFixture(), ...boundContext };
	const staged = stageUiPartBundle(input, { stageDir: stageOf() });
	const reqOnDisk = JSON.parse(readFileSync(join(staged.stageDir, 'request.json'), 'utf8'));
	expect(reqOnDisk).toMatchObject(boundContext);

	const stageRemote = (tamper?: (dir: string) => void) => {
		const remoteDir = join(home, '.cache', 'harness-ui-part-transport', staged.manifest.runId);
		rmSync(remoteDir, { recursive: true, force: true });
		mkdirSync(remoteDir, { recursive: true });
		for (const name of ['bundle.json', 'manifest.json', 'request.json'])
			cpSync(join(staged.stageDir, name), join(remoteDir, name));
		if (tamper) tamper(remoteDir);
		return remoteDir;
	};

	const loaded = loadUiPartRemoteStage(stageRemote(), {
		planCommit: input.planCommit,
		part: input.part,
		target: input.target,
		allowVitestTesterFallback: true
	});
	expect(loaded.request).toMatchObject(boundContext);
	expect(loaded.manifest).toEqual(staged.manifest);

	const tampers: ((dir: string) => void)[] = [
		(dir) => {
			const r = JSON.parse(readFileSync(join(dir, 'request.json'), 'utf8'));
			r.state = 'closed';
			writeFileSync(join(dir, 'request.json'), JSON.stringify(r));
		},
		(dir) => {
			const r = JSON.parse(readFileSync(join(dir, 'request.json'), 'utf8'));
			r.projectId = 'other-proj';
			writeFileSync(join(dir, 'request.json'), JSON.stringify(r));
		},
		(dir) => {
			const r = JSON.parse(readFileSync(join(dir, 'request.json'), 'utf8'));
			r.visualFixture = { visualFixtureSha256: '0'.repeat(64) };
			writeFileSync(join(dir, 'request.json'), JSON.stringify(r));
		},
		(dir) => {
			const m = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));
			m.stateSha256 = 'c'.repeat(64);
			writeFileSync(join(dir, 'manifest.json'), JSON.stringify(m));
		}
	];
	for (const tamper of tampers) {
		expect(() =>
			loadUiPartRemoteStage(stageRemote(tamper), {
				planCommit: input.planCommit,
				part: input.part,
				target: input.target
			})
		).toThrowError(expect.objectContaining(failed));
	}
	disposeUiPartStage(staged.stageDir);
});

const makeRunner = (
	manifest: ReturnType<typeof verifyUiPartProof>,
	patchProof?: (proof: Record<string, unknown>) => void
) =>
	vi.fn(async (argv: string[]) => {
		if (argv.some((a) => a.includes('/out/'))) {
			const returnedDir = join(argv.at(-1)!);
			const shotDir = join(returnedDir, 'part-AbC123');
			mkdirSync(shotDir, { recursive: true });
			const shot = (width: number) => {
				writeFileSync(join(shotDir, `${width}.png`), png);
				return {
					path: `part-AbC123/${width}.png`,
					width,
					height: 844,
					sha256: digestOf(png),
					state: boundContext.state,
					projectId: boundContext.projectId
				};
			};
			const proof: Record<string, unknown> = {
				ok: true,
				passed: true,
				part: manifest.part,
				target: manifest.target,
				planSha256: manifest.planSha256,
				codeSha256: manifest.codeSha256,
				rowSha256: manifest.rowSha256,
				visualFixtureSha256: manifest.visualFixtureSha256,
				stateSha256: manifest.stateSha256,
				projectIdSha256: manifest.projectIdSha256,
				screenshots: [shot(1440), shot(390)]
			};
			if (patchProof) patchProof(proof);
			writeFileSync(join(returnedDir, 'result.json'), JSON.stringify(proof));
		}
		return { exitCode: 0, stdout: '', stderr: '' };
	});

test('runUiPartOverTransport verifies bound digests in returned proof and refuses mismatches', async () => {
	const input = { ...transportFixture(), ...boundContext };
	const manifest = verifyUiPartProof(input);
	const outDir = join(home, 'out');
	const result = await runUiPartOverTransport(input, {
		outDir,
		runner: makeRunner(manifest),
		env: {}
	});
	expect(result).toMatchObject({
		ok: true,
		passed: true,
		visualFixtureSha256: manifest.visualFixtureSha256,
		stateSha256: manifest.stateSha256,
		projectIdSha256: manifest.projectIdSha256
	});

	for (const patch of [
		(p: Record<string, unknown>) => void (p.visualFixtureSha256 = 'c'.repeat(64)),
		(p: Record<string, unknown>) => void delete p.stateSha256,
		(p: Record<string, unknown>) => void (p.projectIdSha256 = 'c'.repeat(64)),
		(p: Record<string, unknown>) => {
			const shots = p.screenshots as Record<string, unknown>[];
			shots[0].state = 'tampered-state';
		},
		(p: Record<string, unknown>) => {
			const shots = p.screenshots as Record<string, unknown>[];
			shots[0].projectId = 'tampered-project';
		}
	]) {
		await expect(
			runUiPartOverTransport(input, { outDir, runner: makeRunner(manifest, patch), env: {} })
		).rejects.toThrowError(expect.objectContaining(failed));
	}

	expect(() =>
		verifyUiPartReturnedProof(verifyUiPartProof(transportFixture()), {
			ok: true,
			passed: true,
			part: manifest.part,
			target: manifest.target,
			planSha256: manifest.planSha256,
			codeSha256: manifest.codeSha256,
			rowSha256: manifest.rowSha256,
			stateSha256: manifest.stateSha256
		})
	).toThrowError(expect.objectContaining(failed));
});

import { verifyUiPartReturnedProof } from '../src/commands/development-tooling/factory-command/factoryRunUiPartTransportExecute';
