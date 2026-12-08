import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { validateFactorySpec } from '../../../packages/factory-runtime/src';
import { runFactoryDesign } from '../../../src/commands/planning-collaboration/design-command/factoryDesignRunner';
import { loadDoorLockFixture } from '../../support/factories/doorLockFixture';

const tempDirs: string[] = [];

function git(cwd: string, ...args: string[]): string {
	return execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
}

function makeTempRepo(): string {
	const dir = mkdtempSync(join(tmpdir(), 'design-factory-e2e-'));
	tempDirs.push(dir);
	git(dir, 'init', '--quiet');
	git(dir, 'config', 'user.name', 'Test');
	git(dir, 'config', 'user.email', 'test@example.test');
	return dir;
}

afterEach(() => {
	while (tempDirs.length > 0) {
		rmSync(tempDirs.pop()!, { recursive: true, force: true });
	}
});

describe('harness design factory DoorLock --mock E2E (#979)', () => {
	it('draws only factory.json, renders diagrams and review sheet PNGs, and posts through mocked review gate', async () => {
		const root = makeTempRepo();
		const fixture = loadDoorLockFixture();

		const receipt = await runFactoryDesign('DoorLock', {
			root,
			mock: true,
			goal: fixture.summary
		});

		expect(receipt.mode).toBe('MOCK');
		expect(receipt.costUsd).toBe(0);
		expect(receipt.selfCheck.valid).toBe(true);
		expect(receipt.factoryPath).toBe('designs/factories/DoorLock/factory.json');

		const designDir = join(root, 'designs/factories/DoorLock');
		expect(readdirSync(designDir)).toEqual(['factory.json']);

		const written = JSON.parse(readFileSync(join(designDir, 'factory.json'), 'utf8'));
		expect(validateFactorySpec(written).valid).toBe(true);
		expect(written.name).toBe('DoorLock');

		const expectedBlob = git(root, 'hash-object', join(designDir, 'factory.json'));
		expect(receipt.blob).toBe(expectedBlob);
		expect(receipt.review.blob).toBe(expectedBlob);
		expect(receipt.review.mode).toBe('MOCK');
		expect(receipt.review.question).toMatch(/^Review the design \([a-f0-9]{12}\)\?$/);

		expect(existsSync(receipt.sheetHtmlPath)).toBe(true);
		expect(existsSync(receipt.diagramPaths.line)).toBe(true);
		expect(existsSync(receipt.diagramPaths.states)).toBe(true);
		expect(existsSync(receipt.diagramPaths.flows)).toBe(true);
		expect(existsSync(receipt.diagramPaths.data)).toBe(true);
		expect(receipt.sheetPngPaths.desktop).toBeTruthy();
		expect(receipt.sheetPngPaths.phone).toBeTruthy();
		expect(existsSync(receipt.sheetPngPaths.desktop!)).toBe(true);
		expect(existsSync(receipt.sheetPngPaths.phone!)).toBe(true);
	}, 60_000);
});
