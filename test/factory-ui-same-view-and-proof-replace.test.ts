import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { uiScreenshotBuildId } from '../src/commands/development-tooling/factory-command/factoryRunUiScreenshotProofCollect';
import { canonicalProofRunRoot, publishUiScreenshotIndex, UI_SCREENSHOT_INDEX_PATH } from '../src/commands/development-tooling/factory-command/factoryRunUiScreenshotProofPublish';
import type { UiScreenshotPublishedIndex, UiScreenshotRecord } from '../src/commands/development-tooling/factory-command/factoryRunUiScreenshotProof.types';
import { verifyReachPixelDiff } from '../src/commands/development-tooling/factory-command/factoryRunUiStateCaptureReuse';
import { normalizeProposalPlan } from '../src/commands/development-tooling/factory-command/uiWiringReplayNormalize';

const tmpDirs: string[] = [];
function makeTmp(): string {
	const dir = mkdtempSync(join(tmpdir(), 'harness-e1-e2-'));
	tmpDirs.push(dir);
	return dir;
}

afterEach(() => {
	while (tmpDirs.length) rmSync(tmpDirs.pop()!, { recursive: true, force: true });
});

function makeRecord(opts: {
	targetId: string;
	target: string;
	state: string;
	viewport: 'desktop' | 'tablet' | 'phone';
	path: string;
	sha256: string;
	buildId?: string;
	projectId?: string;
}): UiScreenshotRecord {
	const dims = opts.viewport === 'desktop' ? [1440, 900] : opts.viewport === 'tablet' ? [768, 1024] : [390, 844];
	return {
		targetId: opts.targetId,
		target: opts.target,
		targetKind: 'page',
		state: opts.state,
		viewport: opts.viewport,
		width: dims[0],
		height: dims[1],
		path: opts.path,
		sha256: opts.sha256,
		codeSha256: 'c'.repeat(64),
		planSha256: 'p'.repeat(64),
		buildId: opts.buildId ?? 'ui-build:aaaaaaaaaaaa:111111111111:dddddddddddd',
		projectId: opts.projectId ?? 'hub',
		capturedAt: '2026-12-14T09:00:00.000Z',
		bytes: 128,
		capturedHost: 'harbor-mbp-2'
	};
}

function makePublished(targetId: string, target: string, stateShas: Record<string, string>): UiScreenshotPublishedIndex {
	const entries: UiScreenshotRecord[] = [];
	for (const [state, shaPrefix] of Object.entries(stateShas)) {
		for (const viewport of ['desktop', 'tablet', 'phone'] as const) {
			entries.push(makeRecord({
				targetId,
				target,
				state,
				viewport,
				path: `proof-artifacts/${targetId}/${state.replace(/\s+/g, '-')}/${viewport}.png`,
				sha256: `${shaPrefix}-${viewport}`.padEnd(64, '0')
			}));
		}
	}
	return { indexPath: UI_SCREENSHOT_INDEX_PATH, entries };
}

describe('E1: sameViewAs reach-state screenshot parity', () => {
	const target = { part: 'HubVaultPage', path: 'packages/hub/src/routes/vault/+page.svelte' };

	it('passes when a state declares sameViewAs="populated" and renders identical screenshots', () => {
		const entries = new Map<string, Record<string, unknown>>([
			['populated', { name: 'populated' }],
			['pending approval', { name: 'pending approval', reach: { clicks: [{ selector: 'button#pg-pending' }] }, sameViewAs: 'populated' }]
		]);
		const published = makePublished(target.part, target.path, {
			populated: 'same-hash',
			'pending approval': 'same-hash'
		});
		expect(() => verifyReachPixelDiff(
			{ outDir: '/tmp/unused', targets: [target], plan: {} } as never,
			published,
			new Map([[target.part, ['populated', 'pending approval']]]),
			entries
		)).not.toThrow();
	});

	it('fails when a state declares sameViewAs="populated" but renders different screenshots', () => {
		const entries = new Map<string, Record<string, unknown>>([
			['populated', { name: 'populated' }],
			['pending approval', { name: 'pending approval', reach: { clicks: [{ selector: 'button#pg-pending' }] }, sameViewAs: 'populated' }]
		]);
		const published = makePublished(target.part, target.path, {
			populated: 'hash-a',
			'pending approval': 'hash-b'
		});
		expect(() => verifyReachPixelDiff(
			{ outDir: '/tmp/unused', targets: [target], plan: {} } as never,
			published,
			new Map([[target.part, ['populated', 'pending approval']]]),
			entries
		)).toThrow(/declares sameViewAs="populated" but rendered different screenshots/);
	});

	it('still fails when a reach state without sameViewAs renders identical screenshots to populated', () => {
		const otherTarget = { part: 'HubTasksPage', path: 'packages/hub/src/routes/tasks/+page.svelte' };
		const entries = new Map<string, Record<string, unknown>>([
			['populated', { name: 'populated' }],
			['filterBlocked', { name: 'filterBlocked', reach: { clicks: [{ selector: 'button#f-blocked' }] } }]
		]);
		const published = makePublished(otherTarget.part, otherTarget.path, {
			populated: 'same-hash',
			filterBlocked: 'same-hash'
		});
		expect(() => verifyReachPixelDiff(
			{ outDir: '/tmp/unused', targets: [otherTarget], plan: {} } as never,
			published,
			new Map([[otherTarget.part, ['populated', 'filterBlocked']]]),
			entries
		)).toThrow(/has a reach sequence but rendered identical screenshots to "populated"/);
	});

	it('declares sameViewAs="populated" on HubVaultPage pending approval during replay normalization', () => {
		const plan = {
			target: 'HubVaultPage',
			bindings: [{ kind: 'field', component: 'packages/hub/src/routes/vault/+page.svelte', field: 'requests' }],
			states: [
				{ name: 'populated', when: 'Vault has pending requests', shows: 'Pending requests', fixtureProps: { 'packages/hub/src/routes/vault/+page.svelte': { requests: [] } } },
				{ name: 'pending approval', notApplicable: 'no pending' }
			]
		};
		const { plan: normalized } = normalizeProposalPlan(plan as unknown as Parameters<typeof normalizeProposalPlan>[0]);
		const pending = ((normalized.states ?? []) as Array<Record<string, unknown>>).find((s) => s.name === 'pending approval');
		expect(pending?.sameViewAs).toBe('populated');
	});
});

describe('E2: same-run proof-artifacts replacement vs different-run refusal', () => {
	function writeShot(outDir: string, relPath: string, payload: string): string {
		const full = join(outDir, ...relPath.split('/'));
		mkdirSync(join(full, '..'), { recursive: true });
		const buf = Buffer.from(payload, 'utf8');
		writeFileSync(full, buf);
		return createHash('sha256').update(buf).digest('hex');
	}

	it('archives the entire old proof-artifacts/ dir on failed run -> resume -> repair (new codeSha) -> publish without mixing', () => {
		const outDir = makeTmp();
		const planCommit = 'fed349179e5c1111111111111111111111111111';
		const planSha256 = '2f5dff89c49d'.padEnd(64, 'a');
		const attempt1BuildId = uiScreenshotBuildId({ planCommit, planSha256, codeSha256: '2fba352b6a0f'.padEnd(64, '1') });
		const repairedBuildId = uiScreenshotBuildId({ planCommit, planSha256, codeSha256: '364ec1c17173'.padEnd(64, '2') });
		const oldSha = writeShot(outDir, 'screenshots/HubVaultPage/populated/desktop.png', 'attempt-1-png');
		const oldExtraSha = writeShot(outDir, 'screenshots/HubVaultPage/extra/desktop.png', 'attempt-1-extra');
		publishUiScreenshotIndex({
			outDir,
			buildId: attempt1BuildId,
			projectId: 'hub',
			runId: 'run-vault-1',
			now: new Date('2026-12-14T09:27:00.000Z'),
			records: [
				makeRecord({ targetId: 'HubVaultPage', target: 'p.svelte', state: 'populated', viewport: 'desktop', path: 'screenshots/HubVaultPage/populated/desktop.png', sha256: oldSha, buildId: attempt1BuildId }),
				makeRecord({ targetId: 'HubVaultPage', target: 'p.svelte', state: 'extra', viewport: 'desktop', path: 'screenshots/HubVaultPage/extra/desktop.png', sha256: oldExtraSha, buildId: attempt1BuildId })
			],
			replaceSameRun: true
		});

		const newSha = writeShot(outDir, 'screenshots/HubVaultPage/populated/desktop.png', 'attempt-2-repaired-png');
		// Second independent run of the SAME pin + planSha into the SAME folder MUST be refused
		expect(() => publishUiScreenshotIndex({
			outDir,
			buildId: repairedBuildId,
			projectId: 'hub',
			runId: 'run-vault-2',
			now: new Date('2026-12-14T09:50:00.000Z'),
			records: [
				makeRecord({ targetId: 'HubVaultPage', target: 'p.svelte', state: 'populated', viewport: 'desktop', path: 'screenshots/HubVaultPage/populated/desktop.png', sha256: newSha, buildId: repairedBuildId })
			],
			replaceSameRun: true
		})).toThrow(/artifact index already published differently/);

		// Resume/repair of the FIRST run (same runId) archives the old set intact and publishes the new set
		const second = publishUiScreenshotIndex({
			outDir,
			buildId: repairedBuildId,
			projectId: 'hub',
			runId: 'run-vault-1',
			now: new Date('2026-12-14T09:51:00.000Z'),
			records: [
				makeRecord({ targetId: 'HubVaultPage', target: 'p.svelte', state: 'populated', viewport: 'desktop', path: 'screenshots/HubVaultPage/populated/desktop.png', sha256: newSha, buildId: repairedBuildId })
			],
			replaceSameRun: true
		});

		expect(second.entries).toHaveLength(1);
		expect(second.entries[0].sha256).toBe(newSha);
		// Old extra PNG must NOT remain mixed into active proof-artifacts/
		expect(existsSync(join(outDir, 'proof-artifacts/HubVaultPage/extra/desktop.png'))).toBe(false);
		expect(readFileSync(join(outDir, 'proof-artifacts/HubVaultPage/populated/desktop.png'), 'utf8')).toBe('attempt-2-repaired-png');

		const idx = JSON.parse(readFileSync(join(outDir, UI_SCREENSHOT_INDEX_PATH), 'utf8'));
		expect(idx.buildId).toBe(repairedBuildId);
		expect(idx.runId).toBe('run-vault-1');
		expect(idx.replacedProofs).toHaveLength(1);
		const archivedDir = join(outDir, idx.replacedProofs[0]);
		expect(readFileSync(join(archivedDir, 'HubVaultPage/populated/desktop.png'), 'utf8')).toBe('attempt-1-png');
		expect(readFileSync(join(archivedDir, 'HubVaultPage/extra/desktop.png'), 'utf8')).toBe('attempt-1-extra');
		expect(existsSync(join(archivedDir, 'index.json'))).toBe(true);
	});

	it('accepts resume from another session (same root folder) and legacy old index without runId', () => {
		const root = makeTmp();
		const runDir = join(root, '092725', 'Vault');
		const resumeDir = join(runDir, 'resume-095043');
		mkdirSync(resumeDir, { recursive: true });
		expect(canonicalProofRunRoot(resumeDir)).toBe(canonicalProofRunRoot(runDir));

		const planCommit = 'fed349179e5c1111111111111111111111111111';
		const planSha256 = '2f5dff89c49d'.padEnd(64, 'a');
		const b1 = uiScreenshotBuildId({ planCommit, planSha256, codeSha256: '2fba352b6a0f'.padEnd(64, '1') });
		const b2 = uiScreenshotBuildId({ planCommit, planSha256, codeSha256: '364ec1c17173'.padEnd(64, '2') });

		// Write a legacy index.json WITHOUT a runId field (like 092725/Vault/resume-095043)
		const oldSha = writeShot(resumeDir, 'screenshots/HubVaultPage/populated/desktop.png', 'legacy-png');
		mkdirSync(join(resumeDir, 'proof-artifacts/HubVaultPage/populated'), { recursive: true });
		writeFileSync(join(resumeDir, 'proof-artifacts/HubVaultPage/populated/desktop.png'), 'legacy-png');
		writeFileSync(
			join(resumeDir, UI_SCREENSHOT_INDEX_PATH),
			JSON.stringify({
				schemaVersion: 1,
				buildId: b1,
				projectId: 'hub',
				publishedAt: '2026-12-14T09:50:43.000Z',
				entries: [makeRecord({ targetId: 'HubVaultPage', target: 'p.svelte', state: 'populated', viewport: 'desktop', path: 'proof-artifacts/HubVaultPage/populated/desktop.png', sha256: oldSha, buildId: b1 })]
			}, null, 2) + '\n'
		);

		// Resume in a different session (default runId derived from root run folder) replaces and archives cleanly
		const newSha = writeShot(resumeDir, 'screenshots/HubVaultPage/populated/desktop.png', 'resumed-new-session-png');
		const res = publishUiScreenshotIndex({
			outDir: resumeDir,
			buildId: b2,
			projectId: 'hub',
			now: new Date('2026-12-14T10:02:00.000Z'),
			records: [makeRecord({ targetId: 'HubVaultPage', target: 'p.svelte', state: 'populated', viewport: 'desktop', path: 'screenshots/HubVaultPage/populated/desktop.png', sha256: newSha, buildId: b2 })],
			replaceSameRun: true
		});
		expect(res.entries[0].sha256).toBe(newSha);
		const idx = JSON.parse(readFileSync(join(resumeDir, UI_SCREENSHOT_INDEX_PATH), 'utf8'));
		expect(idx.runId).toBe('092725/Vault');
		expect(readFileSync(join(resumeDir, UI_SCREENSHOT_INDEX_PATH), 'utf8')).not.toContain('/Users/');
		expect(idx.replacedProofs).toHaveLength(1);
	});

	it('normalizes nested resumes, matches MB2 and local paths, and converts legacy absolute runId without leaking /Users/', () => {
		expect(canonicalProofRunRoot('builds/030004/ChiefOfStaffWidget/resume-032703/resume-033413')).toBe('030004/ChiefOfStaffWidget');
		expect(canonicalProofRunRoot('/Users/harbor/mb2/builds/092725/Vault/resume-095043')).toBe(
			canonicalProofRunRoot('/Users/localdev/projects/harness/output/builds/092725/Vault')
		);
		expect(canonicalProofRunRoot('/Users/harbor/mb2/builds/092725/Vault/resume-095043')).toBe('092725/Vault');

		const root = makeTmp();
		const resumeDir = join(root, '092725', 'Vault', 'resume-095043');
		mkdirSync(resumeDir, { recursive: true });
		const planCommit = 'fed349179e5c1111111111111111111111111111';
		const planSha256 = '2f5dff89c49d'.padEnd(64, 'a');
		const b1 = uiScreenshotBuildId({ planCommit, planSha256, codeSha256: '2fba352b6a0f'.padEnd(64, '1') });
		const b2 = uiScreenshotBuildId({ planCommit, planSha256, codeSha256: '364ec1c17173'.padEnd(64, '2') });
		const oldSha = writeShot(resumeDir, 'screenshots/HubVaultPage/populated/desktop.png', 'old-abs');
		mkdirSync(join(resumeDir, 'proof-artifacts/HubVaultPage/populated'), { recursive: true });
		writeFileSync(join(resumeDir, 'proof-artifacts/HubVaultPage/populated/desktop.png'), 'old-abs');
		writeFileSync(
			join(resumeDir, UI_SCREENSHOT_INDEX_PATH),
			JSON.stringify({
				schemaVersion: 1,
				buildId: b1,
				projectId: 'hub',
				runId: '/Users/someone/builds/092725/Vault',
				publishedAt: '2026-12-14T09:50:43.000Z',
				entries: [makeRecord({ targetId: 'HubVaultPage', target: 'p.svelte', state: 'populated', viewport: 'desktop', path: 'proof-artifacts/HubVaultPage/populated/desktop.png', sha256: oldSha, buildId: b1 })]
			}, null, 2) + '\n'
		);

		const newSha = writeShot(resumeDir, 'screenshots/HubVaultPage/populated/desktop.png', 'new-rel');
		publishUiScreenshotIndex({
			outDir: resumeDir,
			buildId: b2,
			projectId: 'hub',
			now: new Date('2026-12-14T10:06:00.000Z'),
			records: [makeRecord({ targetId: 'HubVaultPage', target: 'p.svelte', state: 'populated', viewport: 'desktop', path: 'screenshots/HubVaultPage/populated/desktop.png', sha256: newSha, buildId: b2 })],
			replaceSameRun: true
		});
		const rawIdx = readFileSync(join(resumeDir, UI_SCREENSHOT_INDEX_PATH), 'utf8');
		expect(rawIdx).not.toContain('/Users/');
		expect(JSON.parse(rawIdx).runId).toBe('092725/Vault');
	});

	it('still refuses a DIFFERENT run (different pin, different planSha, or different projectId) even when replaceSameRun is true', () => {
		const outDir = makeTmp();
		const run1Id = uiScreenshotBuildId({ planCommit: 'aaaaaaaaaaaa', planSha256: '111111111111'.padEnd(64, '0'), codeSha256: 'dddddddddddd'.padEnd(64, '0') });
		const sha1 = writeShot(outDir, 'screenshots/HubVaultPage/populated/desktop.png', 'run-1-png');
		publishUiScreenshotIndex({
			outDir,
			buildId: run1Id,
			projectId: 'hub',
			records: [makeRecord({ targetId: 'HubVaultPage', target: 'p.svelte', state: 'populated', viewport: 'desktop', path: 'screenshots/HubVaultPage/populated/desktop.png', sha256: sha1, buildId: run1Id })],
			replaceSameRun: true
		});

		const sha2 = writeShot(outDir, 'screenshots/HubVaultPage/populated/desktop.png', 'run-2-png');
		// Different pin
		const diffPinId = uiScreenshotBuildId({ planCommit: 'bbbbbbbbbbbb', planSha256: '111111111111'.padEnd(64, '0'), codeSha256: 'eeeeeeeeeeee'.padEnd(64, '0') });
		expect(() => publishUiScreenshotIndex({
			outDir,
			buildId: diffPinId,
			projectId: 'hub',
			records: [makeRecord({ targetId: 'HubVaultPage', target: 'p.svelte', state: 'populated', viewport: 'desktop', path: 'screenshots/HubVaultPage/populated/desktop.png', sha256: sha2, buildId: diffPinId })],
			replaceSameRun: true
		})).toThrow(/artifact index already published differently/);

		// Different planSha256
		const diffPlanId = uiScreenshotBuildId({ planCommit: 'aaaaaaaaaaaa', planSha256: '222222222222'.padEnd(64, '0'), codeSha256: 'eeeeeeeeeeee'.padEnd(64, '0') });
		expect(() => publishUiScreenshotIndex({
			outDir,
			buildId: diffPlanId,
			projectId: 'hub',
			records: [makeRecord({ targetId: 'HubVaultPage', target: 'p.svelte', state: 'populated', viewport: 'desktop', path: 'screenshots/HubVaultPage/populated/desktop.png', sha256: sha2, buildId: diffPlanId })],
			replaceSameRun: true
		})).toThrow(/artifact index already published differently/);

		// Different projectId
		const samePinNewCode = uiScreenshotBuildId({ planCommit: 'aaaaaaaaaaaa', planSha256: '111111111111'.padEnd(64, '0'), codeSha256: 'eeeeeeeeeeee'.padEnd(64, '0') });
		expect(() => publishUiScreenshotIndex({
			outDir,
			buildId: samePinNewCode,
			projectId: 'other-project',
			records: [makeRecord({ targetId: 'HubVaultPage', target: 'p.svelte', state: 'populated', viewport: 'desktop', path: 'screenshots/HubVaultPage/populated/desktop.png', sha256: sha2, buildId: samePinNewCode, projectId: 'other-project' })],
			replaceSameRun: true
		})).toThrow(/artifact index already published differently/);

		// Default replaceSameRun omitted refuses even same run
		expect(() => publishUiScreenshotIndex({
			outDir,
			buildId: samePinNewCode,
			projectId: 'hub',
			records: [makeRecord({ targetId: 'HubVaultPage', target: 'p.svelte', state: 'populated', viewport: 'desktop', path: 'screenshots/HubVaultPage/populated/desktop.png', sha256: sha2, buildId: samePinNewCode })]
		})).toThrow(/artifact index already published differently/);
	});
});
