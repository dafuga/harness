import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { vi } from 'vitest';
import { runUiPartRemoteStage } from '../../src/commands/development-tooling/factory-command/factoryRunUiPartRemote';
import { stageUiPartBundle } from '../../src/commands/development-tooling/factory-command/factoryRunUiPartTransportPlan';
import { syntheticPng } from './syntheticPng';
import { digestOf, transportFixture } from './uiPartTransportFixture';
import { configureTestProfile } from './uiPartTesterRepo';

export type WireTester = (
	rootDir: string,
	request: Record<string, unknown>,
	outDir: string
) => Promise<Record<string, unknown>>;

export function plantWireSiblings(home: string) {
	const entries = [
		[join(home, 'keep.txt'), 'home sibling'],
		[join(home, 'projects', 'harness', 'src', 'keep.ts'), 'repo sibling'],
		[join(home, '.cache', 'other', 'keep.txt'), 'cache sibling']
	] as const;
	for (const [path, text] of entries) {
		mkdirSync(join(path, '..'), { recursive: true });
		writeFileSync(path, text);
	}
	return entries;
}

export function wireRemoteStageDir(remoteHome: string, runId: string) {
	return join(remoteHome, '.cache', 'harness-ui-part-transport', runId);
}

/** Stand-in for the real tester on remote-builder: writes real PNG bytes, no Chromium. */
export const fakeWireTester: WireTester = async (_rootDir, request, outDir) => {
	const rows = request['judge-rows'] as { part: string; target: string }[];
	const row = rows.find((r) => r.part === request.part && r.target === request.target)!;
	const dir = join(outDir, 'part-AbC123');
	mkdirSync(dir, { recursive: true });
	const screenshots = [1440, 390].map((width) => {
		const bytes = syntheticPng(width, 844);
		const path = join(dir, `${width}.png`);
		writeFileSync(path, bytes, { flag: 'wx' });
		return { path, width, height: 844, sha256: digestOf(bytes) };
	});
	return {
		ok: true,
		passed: true,
		part: request.part,
		target: request.target,
		planSha256: request.planSha256,
		codeSha256: digestOf(String(request['ui-part-code'])),
		rowSha256: digestOf(JSON.stringify(row)),
		screenshots
	};
};
export const fakeWireTesterSpy = () => vi.fn(fakeWireTester);

/** Simulate remote-builder: move staged files into the fake remote home, run the real remote core. */
export function fakeWireTransportRunner(
	remoteHome: string,
	root: string,
	tester: WireTester,
	calls: string[][]
) {
	return async (argv: string[]) => {
		calls.push([...argv]);
		const joined = argv.join(' ');
		const remoteStage = wireRemoteStageDir(remoteHome, /part-[a-f0-9]{12}/.exec(joined)![0]);
		if (joined.includes('mkdir -p')) mkdirSync(remoteStage, { recursive: true });
		if (joined.includes('/out/')) {
			cpSync(join(remoteStage, 'out'), argv.at(-1)!.slice(0, -1), { recursive: true });
		} else if (joined.includes('bundle.json')) {
			const localDir = join(argv.find((a) => a.includes('bundle.json'))!, '..');
			for (const name of ['bundle.json', 'manifest.json', 'request.json'])
				cpSync(join(localDir, name), join(remoteStage, name));
		}
		if (joined.includes('bun ')) {
			configureTestProfile(root);
			const m = JSON.parse(readFileSync(join(remoteStage, 'manifest.json'), 'utf8'));
			await runUiPartRemoteStage({
				stageDir: remoteStage,
				repoRoot: root,
				planCommit: m.planCommit,
				part: m.part,
				target: m.target,
				tester,
				env: {}
			});
		}
		if (joined.includes('rm -rf')) rmSync(remoteStage, { recursive: true, force: true });
		return { exitCode: 0, stdout: '', stderr: '' };
	};
}

export function stageWireRemote(root: string, remoteHome: string, tamper?: (dir: string) => void) {
	const staged = stageUiPartBundle(transportFixture(), {
		stageDir: join(root, 'harness-ui-part-transport-local1')
	});
	const dir = wireRemoteStageDir(remoteHome, staged.manifest.runId);
	mkdirSync(dir, { recursive: true });
	for (const name of ['bundle.json', 'manifest.json', 'request.json'])
		cpSync(join(staged.stageDir, name), join(dir, name));
	if (tamper) tamper(dir);
	return { dir, manifest: staged.manifest };
}

export function wireRemoteCall(
	root: string,
	dir: string,
	manifest: { planCommit: string; part: string; target: string },
	tester: WireTester
) {
	return runUiPartRemoteStage({
		stageDir: dir,
		repoRoot: root,
		planCommit: manifest.planCommit,
		part: manifest.part,
		target: manifest.target,
		tester,
		env: {}
	});
}
