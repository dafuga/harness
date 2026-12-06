import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { runHubAgentsFixturePlan } from '../../support/build-plan-hub-agents-fixture';
import { withTempRepo } from '../../support/temporary';

interface PlannedMainRow {
	name: string;
	description: string;
	image: string;
}

interface PlannedSharedRow {
	name: string;
	description: string;
	decision: string;
	designMatch: string | null;
	usedBy?: string[];
	styleVariants?: { label?: string; style: string }[];
}

function assertCloseAndButtons(shared: PlannedSharedRow[]) {
	const sendPart = shared.find((p) => /send/i.test(p.description) && /icon/i.test(p.name));
	expect(sendPart).toBeDefined();
	expect(sendPart?.description).not.toMatch(/also covers ["']?close/i);
	const hasCloseVariant = sendPart?.styleVariants?.some((v) => /close/i.test(v.label ?? ''));
	expect(Boolean(hasCloseVariant)).toBe(false);

	const closePart = shared.find(
		(p) =>
			p.decision === 'reuse' &&
			(p.designMatch === 'IconOnlyCloseButton' || p.designMatch === 'CloseIconButton')
	);
	expect(closePart).toBeDefined();
	expect(closePart?.name).not.toBe(sendPart?.name);

	const statusRow = shared.find((p) => p.name === 'Agent status row');
	expect(statusRow).toBeDefined();
	expect(statusRow?.description).not.toMatch(/Approve Sat 09:00|Not yet/i);
	expect(shared.find((p) => p.name === 'Action button')).toBeDefined();
}

function assertMainAndBubbles(main: PlannedMainRow[], shared: PlannedSharedRow[]) {
	const mainNames = main.map((m) => m.name);
	expect(mainNames).not.toContain('Agent status group');
	expect(mainNames).not.toContain('Agent row');
	expect(mainNames).not.toContain('Decision buttons');
	expect(mainNames).not.toContain('Message composer');
	for (const sec of main.slice(1)) {
		expect(sec.description).not.toMatch(/\breusable control\b/i);
	}

	expect(shared.some((p) => p.designMatch === 'CardFrame')).toBe(false);
	const bubble = shared.find((p) => /message bubble/i.test(p.name));
	expect(bubble).toBeDefined();
	expect(bubble?.designMatch).not.toBe('CardFrame');
	expect(bubble?.styleVariants?.length ?? 0).toBeGreaterThanOrEqual(1);
}

describe('nteq22 HubAgentsDialog (run-SFE1Ze): close X, main/shared separation, and MessageBubble', () => {
	test('keeps close X separate from Send, removes duplicate/reusable main rows, and plans chat bubbles as MessageBubble', () =>
		withTempRepo(async ({ root, git }) => {
			const run = await runHubAgentsFixturePlan(root, git);
			expect(run.stderr).toContain('MOCK');
			expect(run.exitCode, run.stderr).toBe(0);
			const result = JSON.parse(run.stdout) as {
				imageFolder: string;
				main: PlannedMainRow[];
				shared: PlannedSharedRow[];
			};
			assertCloseAndButtons(result.shared);
			assertMainAndBubbles(result.main, result.shared);
			const check = JSON.parse(await readFile(join(root, result.imageFolder, 'check.json'), 'utf8'));
			expect(check.passed).toBe(true);
		}), 90000);
});
