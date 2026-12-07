// @harness-uid u_adop5sbxsr
// @harness-uid u_mp915merge
import { z } from 'zod';
import type { ReceiptGateVerdict, ReceiptPartRow } from './mergeParts.types';

const stageSchema = z.object({
	stage: z.string(),
	result: z.enum(['pass', 'fail']),
	computer: z.string().optional()
});

const partSchema = z.object({
	name: z.string().min(1),
	component: z.string().min(1),
	target: z.string().min(1),
	test: z.string().min(1),
	reused: z.boolean(),
	landed: z.string().optional(),
	checkpoint: z.string().optional(),
	computer: z.string().optional(),
	handoff: z.object({ doctor: z.string().optional() }).optional(),
	registry: z.object({ state: z.string().optional() }).optional(),
	stages: z.array(stageSchema)
});

const receiptSchema = z.object({
	schemaVersion: z.literal(1),
	mode: z.literal('live'),
	item: z.string().optional(),
	status: z.enum(['built', 'parts-built']),
	taskBuild: z.object({
		judge: z.object({ hash: z.string().min(1) }),
		selected: z.array(z.string()).optional(),
		parts: z.array(partSchema).min(1)
	})
});

export function checkReceiptGate(
	raw: object | null | undefined,
	expectedHost: string,
	expectedItem?: string
): ReceiptGateVerdict {
	const parsed = receiptSchema.safeParse(raw);
	if (!parsed.success) {
		return {
			ok: false,
			reason: `Invalid live receipt: ${parsed.error.issues[0]?.message}`,
			partTests: []
		};
	}
	if (expectedItem && parsed.data.item && parsed.data.item !== expectedItem) {
		return {
			ok: false,
			reason: `Receipt item "${parsed.data.item}" does not match "${expectedItem}".`,
			partTests: []
		};
	}
	const { parts, selected } = parsed.data.taskBuild;
	const scoped = selected?.length ? parts.filter((part) => selected.includes(part.name)) : parts;
	if (!scoped.length) {
		return { ok: false, reason: 'Receipt contains no parts in scope.', partTests: [] };
	}
	for (const part of scoped) {
		const problem = checkPart(part, expectedHost);
		if (problem) return { ok: false, reason: problem, partTests: [] };
	}
	return { ok: true, partTests: scoped.filter((part) => !part.reused).map((part) => part.test) };
}

function checkPart(part: ReceiptPartRow, expectedHost: string): string | undefined {
	if (part.handoff?.doctor)
		return `Part ${part.name} has an open handoff (${part.handoff.doctor}).`;
	if (part.registry?.state === 'wait')
		return `Part ${part.name} is still waiting on shared registry.`;
	if (part.reused) return undefined;
	const latestTester = part.stages.filter((row) => row.stage === 'tester').at(-1);
	if (!latestTester || latestTester.result !== 'pass') {
		return `Part ${part.name} does not have a passing latest tester stage.`;
	}
	if (!part.landed && !part.checkpoint) {
		return `Part ${part.name} has neither landed nor checkpoint commit.`;
	}
	return checkHost(part.name, latestTester.computer, part.computer, expectedHost);
}

function checkHost(
	name: string,
	stageHost: string | undefined,
	partHost: string | undefined,
	expectedHost: string
): string | undefined {
	if (!stageHost && !partHost) {
		return `Part ${name} has no judging host recorded; expected "${expectedHost}".`;
	}
	if (stageHost && stageHost !== expectedHost) {
		return `Part ${name} tester stage judged on "${stageHost}", expected "${expectedHost}".`;
	}
	if (partHost && partHost !== expectedHost) {
		return `Part ${name} part computer is "${partHost}", expected "${expectedHost}".`;
	}
	return undefined;
}
