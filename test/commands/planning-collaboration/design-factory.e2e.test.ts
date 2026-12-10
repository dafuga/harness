import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { validateFactorySpec } from '../../../packages/factory-runtime/src';
import {
	approveFactoryDesign,
	checkFactoryDesignApproval,
	commitAndAsk,
	createFakeAskNotifier,
	runFactoryDesign
} from '../../../src/commands/planning-collaboration/design-command/factoryDesignRunner';
import {
	formatDesignSheetAiLadder,
	wrapDesignSheetBadgeLines
} from '../../../src/commands/planning-collaboration/design-command/factoryDesignSheetLadder';
import { DOOR_LOCK_BRIEF, factoryRepos, git } from '../../support/factories/factoryDesignRepo';

const repos = factoryRepos();
afterEach(() => repos.cleanup());

function pngWidth(path: string): number {
	return readFileSync(path).readUInt32BE(16);
}

async function mockDoorLock(root: string) {
	return runFactoryDesign('DoorLock', { root, mock: true, goal: DOOR_LOCK_BRIEF, item: 'it-979' });
}

function committedFiles(root: string, commit: string): string[] {
	return git(root, 'show', '--name-only', '--format=', commit).split('\n').sort();
}

describe('harness design factory DoorLock --mock E2E (#979)', () => {
	it('draws factory.json and sheet.png, commits only them and asks a fake tracker', async () => {
		const root = repos.make();
		const receipt = await mockDoorLock(root);

		expect(receipt.mode).toBe('MOCK');
		expect(receipt.costUsd).toBe(0);
		expect(receipt.paidCalls).toBe(0);
		expect(receipt.selfCheck.valid).toBe(true);
		expect(receipt.factoryPath).toBe('designs/factories/DoorLock/factory.json');

		const designDir = join(root, 'designs/factories/DoorLock');
		expect(readdirSync(designDir).sort()).toEqual(['factory.json', 'sheet.png']);
		const written = JSON.parse(readFileSync(join(designDir, 'factory.json'), 'utf8'));
		expect(validateFactorySpec(written).valid).toBe(true);
		expect(written.name).toBe('DoorLock');
		expect(receipt.blob).toBe(git(root, 'hash-object', join(designDir, 'factory.json')));

		expect(pngWidth(join(designDir, 'sheet.png'))).toBe(390);
		expect(receipt.sheet.scrollWidth).toBeLessThanOrEqual(390);
		expect(existsSync(receipt.sheetHtmlPath)).toBe(true);
		expect(existsSync(receipt.diagramPaths.line)).toBe(true);
		expect(existsSync(receipt.sheetPngPaths.desktop!)).toBe(true);
		expect(existsSync(receipt.sheetPngPaths.phone!)).toBe(true);

		const head = git(root, 'rev-parse', 'HEAD');
		expect(receipt.ask.commit).toBe(head);
		expect(committedFiles(root, head)).toEqual([
			'designs/factories/DoorLock/factory.json',
			'designs/factories/DoorLock/sheet.png'
		]);
		expect(receipt.ask.notifier).toBe('fake');
		expect(receipt.ask.sent).toEqual([{ item: 'it-979', text: receipt.ask.text }]);
		expect(receipt.ask.text).toContain(head);
	}, 60_000);

	it('draws the review sheet as only the factory-line diagram (#1489)', async () => {
		const root = repos.make();
		const receipt = await mockDoorLock(root);
		const html = readFileSync(receipt.sheetHtmlPath, 'utf8');
		const spec = JSON.parse(readFileSync(join(root, receipt.factoryPath), 'utf8'));
		const body = html.slice(html.indexOf('<body'));

		expect(body.match(/<svg/g)).toHaveLength(1);
		expect(body).toContain('aria-label="Factory line diagram"');
		for (const step of spec.steps) {
			expect(body).toContain(`>${step.id}<`);
			const expectedLines =
				step.kind === 'ai'
					? wrapDesignSheetBadgeLines(`AI · ${formatDesignSheetAiLadder(step.ai)}`)
					: ['CODE'];
			for (const line of expectedLines) {
				expect(body).toContain(line);
			}
		}
		expect(body).not.toMatch(/<table|<pre|<h2/);
		expect(body).not.toMatch(/Interface|Permissions|Failures|Mermaid|States|Budget|Acts for/);
		const viewBoxWidth = Number(/viewBox="0 0 (\d+) /.exec(body)?.[1]);
		expect(viewBoxWidth).toBeLessThanOrEqual(390);
	}, 60_000);
});

describe('harness design factory commit, ask and approve (#979)', () => {
	it('refuses to commit with unrelated staged changes or without a tracker item', async () => {
		const root = repos.make();
		writeFileSync(join(root, 'a.json'), '{}\n');
		writeFileSync(join(root, 'other.txt'), 'unrelated\n');
		git(root, 'add', 'other.txt');
		const ask = { root, files: ['a.json'], message: 'chore: ask', question: 'Review?' };
		const notifier = createFakeAskNotifier();
		await expect(commitAndAsk({ ...ask, item: 'it-1', notifier })).rejects.toThrow(
			/unrelated changes staged.*other\.txt/
		);
		git(root, 'reset', '--quiet');
		await expect(commitAndAsk({ ...ask, item: '', notifier })).rejects.toThrow(/no item/);
		expect(notifier.sent).toEqual([]);
		expect(git(root, 'log', '--format=%s')).toBe('chore: start');
	});

	it('records approval as commit + sha256 and goes stale when factory.json changes', async () => {
		const root = repos.make();
		const receipt = await mockDoorLock(root);
		const factoryFile = join(root, receipt.factoryPath);
		await expect(
			approveFactoryDesign('DoorLock', { root, commit: '0'.repeat(40) })
		).rejects.toThrow(/commit not found/);

		const approval = await approveFactoryDesign('DoorLock', { root, commit: receipt.ask.commit });
		const saved = JSON.parse(
			readFileSync(join(root, 'designs/factories/DoorLock/approved.json'), 'utf8')
		);
		const sha256 = createHash('sha256').update(readFileSync(factoryFile)).digest('hex');
		expect(saved).toEqual({ commit: receipt.ask.commit, path: receipt.factoryPath, sha256 });
		expect(approval).toEqual(saved);
		expect(checkFactoryDesignApproval('DoorLock', root)).toMatchObject({ state: 'current' });

		appendFileSync(factoryFile, '\n');
		expect(checkFactoryDesignApproval('DoorLock', root)).toMatchObject({ state: 'stale' });
	}, 60_000);
});
