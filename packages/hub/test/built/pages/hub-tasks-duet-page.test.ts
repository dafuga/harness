import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import { duetTasksExample } from '../../../src/built/components/tasks-duet/duetTasks.examples';
import TaskBottomInput from '../../../src/built/components/tasks-duet/TaskBottomInput.svelte';
import TaskMessageBubble from '../../../src/built/components/tasks-duet/TaskMessageBubble.svelte';
import TaskStepsCard from '../../../src/built/components/tasks-duet/TaskStepsCard.svelte';
import HubTasksDuetPage from '../../../src/built/pages/HubTasksDuetPage.svelte';

test('desktop side-by-side renders list and detail without duplicating open questions', () => {
	const { body } = render(HubTasksDuetPage, {
		props: {
			tasks: duetTasksExample,
			desktopSplit: true,
			splitWorkPersonal: true,
			selectedId: 'demo-1'
		}
	});
	expect(body).toContain('Approve Duet Tasks rollout');
	expect(body).toContain(`1 of ${duetTasksExample.length}`);
	expect(body).toContain('Work');
	expect(body).toContain('Personal');
	expect(body).toContain('Both');
	// Question option appears once (in detail pane, not duplicated in the active desktop row).
	const matches = body.match(/Ship mobile and desktop/g) ?? [];
	expect(matches).toHaveLength(1);
	// Done is hidden on demo-1 because a question is open.
	expect(body).not.toContain('✓ Done');
});

test('mobile list shows inline decision options and one-tap Done on ready tasks', () => {
	const { body } = render(HubTasksDuetPage, {
		props: {
			tasks: duetTasksExample,
			desktopSplit: false,
			selectedId: null,
			onDone: () => {}
		}
	});
	expect(body).toContain('Ship mobile and desktop');
	expect(body).toContain('Recommended');
	expect(body).toContain('Done');
	expect(body).toContain('Add a task…');
});

test('mobile detail shows Back button, steps, conversation, and Reply to task composer', () => {
	const { body } = render(HubTasksDuetPage, {
		props: {
			tasks: duetTasksExample,
			desktopSplit: false,
			selectedId: 'demo-1'
		}
	});
	expect(body).toContain('Back to tasks');
	expect(body).toContain('Reply to task');
	expect(body).toContain('Verify desktop split and phone layout');
	expect(body).toContain('The scope bar stays at the top');
});

test('single-list mode hides scope switch and empty state shows All clear', () => {
	const { body } = render(HubTasksDuetPage, {
		props: {
			tasks: [],
			splitWorkPersonal: false,
			desktopSplit: false,
			undoBanner: { taskId: 'demo-2', title: 'Review Explore dark screenshots' }
		}
	});
	expect(body).not.toContain('aria-label="Task scope"');
	expect(body).toContain('All clear');
	expect(body).toContain('Marked done: Review Explore dark screenshots');
	expect(body).toContain('Undo');
});

test('shared Duet components linkify URLs safely and fold earlier steps', () => {
	const msg = render(TaskMessageBubble, {
		props: {
			message: {
				id: 'm2',
				sender: 'agent',
				author: 'Harness',
				text: 'See https://example.com/report for details.',
				time: '1m'
			}
		}
	}).body;
	expect(msg).toContain('href="https://example.com/report"');
	expect(msg).toContain('rel="noopener noreferrer"');

	const steps = render(TaskStepsCard, {
		props: { steps: duetTasksExample[0].steps! }
	}).body;
	expect(steps).toContain('Show 2 completed');
	expect(steps).toContain('Verify desktop split and phone layout');

	const composer = render(TaskBottomInput, { props: { mode: 'reply' } }).body;
	expect(composer).toContain('Reply to task');
	expect(composer).toContain('Add attachment');
});
