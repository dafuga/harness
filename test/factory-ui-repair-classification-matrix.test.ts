import { describe, expect, it } from 'vitest';
import {
	buildVisualRepairPrompt,
	classifyVisualRepairFailure
} from '../src/commands/development-tooling/factory-command/factoryRunUiRepairLoop';

type Case = {
	label: string;
	error: string;
	expectedKind: 'visual-repair' | 'transport-retry';
	expectedDetailInPrompt?: string;
};

const REAL_RECEIPT_CASES: Case[] = [
	{
		label: '031511/ProjectParts — vision judge refusal (Eye review did not pass)',
		error:
			"Eye review did not pass: Renders overview.projectId when overview.projectName is empty instead of the slot-mapped fallback Project; the slot map forbids projectId in this crumb",
		expectedKind: 'visual-repair',
		expectedDetailInPrompt: 'Renders overview.projectId when overview.projectName is empty'
	},
	{
		label: '030126/TaskDetail — vision judge missing slot container',
		error:
			'Eye review did not pass: No .ny-project-identity container exists; the project eyebrow is rendered under .ny-heading-text, so the mapped slot selector does not match at any viewport.',
		expectedKind: 'visual-repair',
		expectedDetailInPrompt: 'No .ny-project-identity container exists'
	},
	{
		label: '031018/ProjectPageDetail — hard DOM eye check asymmetric margins',
		error:
			'PART_REVIEW_FAILED: UI part verification failed [stage=remote-runner]: remote runner on remote-builder failed; check remote repo checkout, pinned planCommit, and remote tester setup (step=run-remote exit=1 stderr=UI part remote failed: Eye review hard check failed (state="populated", part="ProjectPageDetail", viewport=768x1024): Asymmetric page margins on <section.card> at 768x1024 (left=118px, right=46px, diff=72px > 4px))',
		expectedKind: 'visual-repair',
		expectedDetailInPrompt: 'Asymmetric page margins on <section.card>'
	},
	{
		label: '025618/Vault — reach click failure (missing button#pg-history)',
		error:
			'PART_REVIEW_FAILED: UI part verification failed [stage=remote-runner]: remote runner on remote-builder failed (step=run-remote exit=1 stderr=UI part remote failed: history: step=click[0] click on button#pg-history 0 expected clickable element, found 0 elements)',
		expectedKind: 'visual-repair',
		expectedDetailInPrompt: 'click on button#pg-history 0 expected clickable element'
	},
	{
		label: '025447/NeedsYouAnswer — multi-part bracketed page Visual fixture prop type mismatch',
		error:
			'[AskAnswerForm] PART_REVIEW_FAILED: UI part verification failed [stage=remote-runner]: remote runner on remote-builder failed (step=run-remote exit=1 stderr=UI part remote failed [stage=render]: Visual fixture prop type mismatch (state="empty", prop="confirm", expected="unknown", received="null")) ; [HubNeedsYouAnswerPage] PART_REVIEW_FAILED: UI part verification failed [stage=remote-runner]: remote runner on remote-builder failed (step=run-remote exit=1 stderr=UI part remote failed [stage=render]: Visual fixture prop type mismatch (state="empty", prop="ask", expected="unknown", received="null"))',
		expectedKind: 'visual-repair',
		expectedDetailInPrompt: 'prop="ask"'
	},
	{
		label: '024911/ProjectPageDetail — unsupported Svelte prop contract',
		error:
			'PART_REVIEW_FAILED: UI part verification failed [stage=remote-runner]: remote runner on remote-builder failed (step=run-remote exit=1 stderr=UI part remote failed [stage=render]: Unsupported or ambiguous Svelte prop contract: prop "part": Record<string, any> is not allowed)',
		expectedKind: 'visual-repair',
		expectedDetailInPrompt: 'Unsupported or ambiguous Svelte prop contract'
	},
	{
		label: '021558/Agents — vision judge heading duplication',
		error:
			'Eye review did not pass: AgentCard heading duplication: agent.name rendered in both ny-project and h2.ny-q at desktop, tablet and phone',
		expectedKind: 'visual-repair',
		expectedDetailInPrompt: 'AgentCard heading duplication'
	},
	{
		label: '020231/ProjectFactoryDetail — vision judge wrong table column bindings',
		error:
			'Eye review did not pass: Steps table: Inputs equals API request (row.id) and Outputs equals Placement (row.status) at desktop, tablet and phone',
		expectedKind: 'visual-repair',
		expectedDetailInPrompt: 'Inputs equals API request (row.id)'
	},
	{
		label: 'unknown future PART_REVIEW_FAILED kind — defaults to visual-repair with raw text',
		error:
			'PART_REVIEW_FAILED: UI part verification failed [stage=render]: Novel accessibility violation: dialog missing aria-labelledby on section.sheet',
		expectedKind: 'visual-repair',
		expectedDetailInPrompt: 'Novel accessibility violation: dialog missing aria-labelledby'
	},
	{
		label: '023828/TaskDetail — push lock timeout (host infra -> transport-retry)',
		error:
			'PART_REVIEW_FAILED: UI part verification failed [stage=host]: host or transport gate failed (Timed out waiting for push lock on remote-builder)',
		expectedKind: 'transport-retry'
	},
	{
		label: '030004/ChiefOfStaffWidget — Remote out dir already exists (infra -> transport-retry)',
		error:
			'PART_REVIEW_FAILED: UI part verification failed [stage=remote-runner]: remote runner on remote-builder failed (step=run-remote exit=1 stderr=UI part remote failed: Remote out dir already exists)',
		expectedKind: 'transport-retry'
	},
	{
		label: '025618/Vault — E_MODEL_EXEC CLI unavailable (infra -> transport-retry)',
		error: 'E_MODEL_EXEC: Antigravity CLI (agy) unavailable.',
		expectedKind: 'transport-retry'
	},
	{
		label: 'request.json transfer truncated (wire corruption -> transport-retry)',
		error:
			'PART_REVIEW_FAILED: UI part verification failed [stage=remote-runner]: remote runner on remote-builder failed (step=run-remote exit=1 stderr=UI part remote failed: request.json transfer truncated: expected 5242880 bytes, got 12000)',
		expectedKind: 'transport-retry'
	},
	{
		label: 'non-page child Visual fixture prop mismatch (tester fault -> transport-retry)',
		error:
			'PART_REVIEW_FAILED: UI part verification failed [stage=remote-runner]: remote runner on remote-builder failed (step=run-remote exit=1 stderr=UI part remote failed [stage=render]: Visual fixture prop type mismatch (state="empty", part="TaskCard", prop="task", expected="object", received="null"))',
		expectedKind: 'transport-retry'
	}
];

describe('Repair loop failure classification & prompt forwarding matrix (last 40 receipts)', () => {
	it.each(REAL_RECEIPT_CASES)('$label -> $expectedKind', (tc) => {
		const classified = classifyVisualRepairFailure(tc.error);
		expect(classified.kind).toBe(tc.expectedKind);
		if (tc.expectedKind === 'visual-repair' && tc.expectedDetailInPrompt) {
			const prompt = buildVisualRepairPrompt({
				round: 1,
				triggerStep: 'test-part-and-eye-review',
				failingPart: classified.failingPart,
				findings: classified.findings,
				previousCode: '{"files":[]}',
				effort: 'medium'
			});
			expect(prompt).toContain(tc.expectedDetailInPrompt);
		}
	});
});
