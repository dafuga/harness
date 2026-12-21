import { readFileSync } from 'node:fs';
import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import TasksPage from '../../../src/components/projects-sessions/TasksPage.svelte';
import { filterTaskBoard } from '../../../src/lib/factories/TasksFactory';

const styles = readFileSync('src/components/shared-primitives/tasks.css', 'utf8');
const baseTask = {
	id: 'real-id',
	project: 'Harness',
	scope: 'work',
	title: 'Read & review',
	summary: 'Review',
	nextStep: '',
	timeLabel: '5m',
	updatedLabel: '5m',
	state: 'needs-input',
	stateLabel: 'Needs input',
	section: 'important'
} as const;

test('TaskCard renders comment context, Play action and rejects invalid action labels', () => {
	const commented = {
		...baseTask,
		id: 'bf189',
		commentContext: 'From your comment on Staging',
		options: [{ id: 'choose', label: 'Choice', explanation: '' }]
	};
	const blankComment = { ...commented, id: 'blank', commentContext: '   ' };
	const chess = {
		...baseTask,
		id: 'chess',
		actionLabel: 'Play' as const,
		options: [{ id: 'c3', label: '4. c3', explanation: '' }]
	};
	const chessById = {
		...baseTask,
		id: 'chess-id',
		options: [{ id: 'play', label: 'Play', explanation: '' }]
	};
	const invalidAction = {
		...baseTask,
		id: 'bad-label',
		actionLabel: 'Delete' as never,
		options: [{ id: 'x', label: 'X', explanation: '' }]
	};
	const noOptions = {
		...baseTask,
		id: 'no-opts',
		canDone: false,
		actionLabel: 'Play' as const
	};

	expect(filterTaskBoard([commented, blankComment], null, 'staging').rows).toEqual([commented]);

	const html = render(TasksPage, {
		props: { tasks: [commented, blankComment, chess, chessById, invalidAction, noOptions] }
	}).body;
	expect(html).toContain('From your comment on Staging');
	expect(html.match(/class="mut"/g)).toHaveLength(1);
	expect(html.match(/>Play</g)).toHaveLength(2);
	expect(html.match(/>Choose</g)).toHaveLength(3);
	expect(html).not.toContain('>Delete<');
	expect(html.match(/data-task-id="no-opts"[\s\S]*?<\/article>/)?.[0]).not.toContain('>Play<');
	expect(styles).toContain('.hs-shell .hs-content .opus-tasks .page');
	expect(styles).not.toContain('.hs-page-head');
	const shell = readFileSync('../reports/src/lib/styles/hub-home/personal-shell-scope.css', 'utf8');
	expect(shell).toMatch(
		/\.hs-shell\[data-layout='AppShell'\] \.hs-content > \.hs-page-head\s*\{[^}]*padding:/
	);
});
