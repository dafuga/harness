import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import { joinCrops, readPictureSets } from '../scripts/shared-checks/TestFactory/pictureSets';
import { gapList, readGaps, withGaps } from '../scripts/shared-checks/TestFactory/prototypeStates';
import { unitJobs } from '../scripts/shared-checks/checkUnitJobs';
import type { Manifest } from '../scripts/shared-checks/checkUnitProtocol.types';
import { checkedManifest, referencePath } from '../scripts/shared-checks/checkUnitReferences';

const root = fileURLToPath(new URL('..', import.meta.url));

test('the pictures of the compared commit are read from Git', () => {
	const repo = mkdtempSync(join(tmpdir(), 'prototype-states-'));
	try {
		const git = (...args: string[]) =>
			execFileSync('git', ['-C', repo, ...args])
				.toString()
				.trim();
		const who = ['-c', 'user.name=t', '-c', 'user.email=t@example.com'];
		const save = () => {
			git('add', referencePath + '/reference-crops.json');
			git(...who, 'commit', '-qm', 'pictures');
			return git('rev-parse', 'HEAD');
		};
		git('init', '-q');
		git(...who, 'commit', '--allow-empty', '-qm', 'none');
		const none = git('rev-parse', 'HEAD');
		// Keep this legacy comparison on the original set where empty copies default.
		for (const file of ['plan.json', 'reference-crops.json'])
			cpSync(join(root, referencePath, file), join(repo, referencePath, file));
		const path = join(repo, referencePath, 'reference-crops.json');
		const now = readFileSync(path, 'utf8');
		const id = 'page-SignInPage-empty-phone';
		const { shot } = unitJobs(root).find((entry) => entry.id === id)!;
		const before = JSON.parse(now) as Manifest;
		before.crops[id].sha256 = 'b'.repeat(64);
		writeFileSync(path, JSON.stringify(before));
		const own = save();
		writeFileSync(path, now);
		const copied = save();
		expect(readGaps(repo, own)(shot!)).toMatchObject({ lost: true });
		expect(readGaps(repo, copied)(shot!)?.lost).toBeUndefined();
		expect(readGaps(repo, none)(shot!)?.lost).toBeUndefined();
	} finally {
		rmSync(repo, { recursive: true, force: true });
	}
});

test('the approved Hub plan names each missing state, and only states without a picture', () => {
	const dir = join(root, referencePath);
	const { crops: original } = checkedManifest(dir);
	const pictures = joinCrops(original, readPictureSets(root), (set) =>
		checkedManifest(join(root, set)).crops
	);
	const find = readGaps(root);
	const shots = unitJobs(root).flatMap((entry) => entry.shot ?? []);
	expect.soft(shots.filter((shot) => !pictures[shot.id] && !find(shot))).toEqual([]);
	const { states } = JSON.parse(readFileSync(join(dir, 'plan.json'), 'utf8'));
	const named = Object.entries(states.notInPrototype as Record<string, string[]>);
	const stale = named.flatMap(([part, list]) =>
		list
			.filter((state) =>
				shots.every((shot) => shot.part !== part || shot.state !== state || pictures[shot.id])
			)
			.map((state) => `${part} ${state}`)
	);
	expect.soft(stale).toEqual([]);
	const rows = shots.map(({ id }) => ({ id, elapsedMs: 0 }));
	const jobs = shots.map((shot) => ({ id: shot.id, shot, files: [] }));
	const listed = gapList(withGaps(rows, jobs, find), 'not-in-prototype').map((row) => row.id);
	expect(listed).toContain('component-DetailPanel-empty-phone');
	expect(listed).not.toContain('page-SignInPage-empty-phone');
});
