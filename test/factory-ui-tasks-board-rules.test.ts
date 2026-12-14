import ts from 'typescript';
import { describe, expect, it } from 'vitest';

import { formatRequiredFilesPrompt } from '../src/commands/development-tooling/factory-command/uiWiringBundleMerge';
import { normalizeUnknownHubTokens, uiColorTokenIssues } from '../src/commands/development-tooling/factory-command/uiColorTokenCheck';
import { propNames } from '../src/commands/development-tooling/factory-command/uiWiringSourceProps';
import { validateInteractiveStatements } from '../src/commands/development-tooling/factory-command/uiInteractiveScriptValidate';

import { tasksBoardStates } from '../src/commands/development-tooling/factory-command/uiWiringTasksBoardStates';
import { taskDetailRules } from '../src/commands/development-tooling/factory-command/uiWiringRunTargetRules';

it('keeps Tasks page and board prompts and fixtures in display order', () => {
	for (const target of ['HubTasksPage', 'TasksBoard'])
		expect(taskDetailRules(target)).toContain('Needs you, To do, Blocked, In progress, Done');
	const key = 'packages/reports/src/built/components/TasksBoard.svelte';
	const boards = tasksBoardStates().map((state) => state.fixtureProps?.[key]?.columns).filter(Array.isArray);
	expect(boards.length).toBeGreaterThan(0);
	for (const columns of boards)
		expect(columns.map(({ id }: { id: string }) => id)).toEqual(['needs-you', 'todo', 'blocked', 'in-progress', 'done']);
});

function parsePropsIssues(script: string): string[] {
	const file = ts.createSourceFile('test.ts', script, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
	const issues: string[] = [];
	for (const s of file.statements) {
		propNames(file, s, false, (_node, msg) => issues.push(msg));
	}
	return issues;
}

function parseInteractiveIssues(script: string): string[] {
	const file = ts.createSourceFile('test.ts', script, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
	const issues: string[] = [];
	validateInteractiveStatements(file, file.statements, new Set(['close']), (_node, msg) => issues.push(msg));
	return issues;
}

describe('TasksBoard rule fixes (1..4)', () => {
	it('locks exact-contract accepted sub-parts and prints only their props in the prompt', () => {
		const seeded = new Map([
			[
				'packages/reports/src/built/components/AskAnswerForm.svelte',
				{
					content: '<script lang="ts">let { question = "", options = [] } = $props();</script>',
					sourceBuild: '100240/NeedsYouAnswer',
					sha256: 'a'.repeat(64),
					locked: true,
					props: ['options', 'question']
				}
			]
		]);
		const prompt = formatRequiredFilesPrompt(
			[
				'packages/reports/src/built/components/TasksBoard.svelte',
				'packages/reports/src/built/components/AskAnswerForm.svelte'
			],
			seeded
		);
		expect(prompt).toContain('LOCKED accepted sub-parts');
		expect(prompt).toContain('props: [options, question]');
		expect(prompt).not.toContain('you MUST return ALL of these files in ui-part-code on attempt 0: packages/reports/src/built/components/AskAnswerForm.svelte');
	});

	it('normalizes unknown --hx-* tokens before validation and leaves 0 token findings', () => {
		const raw = JSON.stringify({
			files: [
				{
					path: 'packages/reports/src/built/components/AskAnswerForm.svelte',
					content:
						'<div class="btn">Ok</div><style>.btn{font-family:var(--hx-font-mono);color:var(--hx-color-made-up-accent);}</style>'
				}
			]
		});
		const { normalizedJson, normalizations } = normalizeUnknownHubTokens(process.cwd(), raw);
		expect(normalizations.length).toBe(2);
		expect(normalizations.some((n) => n.from === '--hx-font-mono' && n.to === '--hx-font-family-code')).toBe(true);
		expect(normalizations.some((n) => n.from === '--hx-color-made-up-accent' && n.to !== n.from)).toBe(true);
		const remaining = uiColorTokenIssues(process.cwd(), normalizedJson).filter((i) => i.includes('unknown token'));
		expect(remaining).toEqual([]);
	});

	it('allows async () => ({}), async () => {}, and plain static object defaults while refusing computed defaults', () => {
		const ok = parsePropsIssues(
			`let { submitAnswer = async () => ({}), onSubmit = async () => {}, now = { dayIndex: 0, topPct: -1 } }: Props = $props();`
		);
		expect(ok).toEqual([]);

		const bad = parsePropsIssues(`let { now = { dayIndex: Date.now() } }: Props = $props();`);
		expect(bad.some((m) => m.includes('non-static default'))).toBe(true);
	});

	it('allows reading document.activeElement only inside an onkeydown function and forbids all other document/window/timer/storage APIs', () => {
		const allowed = parseInteractiveIssues(`
			function handleDrawerKeydown(e: KeyboardEvent) {
				const cur = typeof document !== 'undefined' ? document.activeElement : null;
				if (e.key === 'Escape') close();
				return cur;
			}
		`);
		expect(allowed).toEqual([]);

		const outsideKeydown = parseInteractiveIssues(`
			function openDrawerForAsk() {
				const cur = document.activeElement;
				return cur;
			}
		`);
		expect(outsideKeydown.some((m) => m.includes('forbidden browser/network/timer API "document"') && m.includes('event.currentTarget'))).toBe(true);

		const badApiInKeydown = parseInteractiveIssues(`
			function handleDrawerKeydown(e: KeyboardEvent) {
				document.querySelector('button');
				window.addEventListener('keydown', () => {});
				setTimeout(() => close(), 10);
			}
		`);
		expect(badApiInKeydown.length).toBeGreaterThanOrEqual(3);
	});
});
