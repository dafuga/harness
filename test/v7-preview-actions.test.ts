import { describe, expect, test } from 'vitest';

describe('v7 preview action classification and wiring', () => {
	test('classifies every main-page action into route, filter, local-toggle, operation, or disabled with plain-English reason', async () => {
		const { classifyV7Action } = await import(
			'../src/commands/development-tooling/factory-command/v7PreviewActions'
		);

		// Routes
		expect(
			classifyV7Action({ prop: 'openTask', label: 'Open task', factory: 'route', step: '/tasks/:id', route: '/tasks/:id' })
		).toMatchObject({ kind: 'route', route: '/tasks/:id' });
		expect(
			classifyV7Action({ prop: 'openProject', label: 'Open project', factory: 'route', step: '/projects/:id', route: '/projects/:id' })
		).toMatchObject({ kind: 'route', route: '/projects/:id' });

		// Existing operations (wired in sample mode without a write)
		expect(
			classifyV7Action({ prop: 'openChat', label: 'Open chat', factory: 'OpenTaskChat', step: 'open-task-chat', apiRequest: 'POST /api/tasks/:id/chat' })
		).toMatchObject({ kind: 'operation', method: 'POST', path: '/api/tasks/:id/chat' });
		expect(
			classifyV7Action({ prop: 'openChat', label: 'Open chat', factory: 'OpenAgentChat', step: 'open-agent-chat', apiRequest: 'POST /api/hub-home/chat' })
		).toMatchObject({ kind: 'operation', method: 'POST', path: '/api/hub-home/chat' });
		expect(
			classifyV7Action({ prop: 'submitAnswer', label: 'Submit answer', factory: 'SubmitAnswer', step: 'submit-answer', apiRequest: 'POST /api/hub-home/chat' })
		).toMatchObject({ kind: 'operation', method: 'POST', path: '/api/hub-home/chat' });
		expect(
			classifyV7Action({ prop: 'controlTask', label: 'Pause', factory: 'ControlTask', step: 'control-task', apiRequest: 'POST /api/tasks/:id/control' })
		).toMatchObject({ kind: 'operation', method: 'POST', path: '/api/tasks/:id/control' });
		expect(
			classifyV7Action({ prop: 'signOut', label: 'Sign out', factory: 'SignOut', step: 'sign-out', apiRequest: 'local only' })
		).toMatchObject({ kind: 'operation', method: 'POST', path: '/api/auth/logout' });

		// Local filters & toggles
		expect(
			classifyV7Action({ prop: 'tracker', label: 'Tracker', factory: 'ReadScheduled', step: 'read-scheduled', apiRequest: 'GET /api/scheduled' })
		).toMatchObject({ kind: 'filter', filterKey: 'source', filterValue: 'tracker' });
		expect(
			classifyV7Action({ prop: 'pending', label: 'Pending', factory: 'ui-local', step: 'filter-requests' })
		).toMatchObject({ kind: 'filter', filterKey: 'status', filterValue: 'pending' });
		expect(
			classifyV7Action({ prop: 'toggleSteps', label: 'Open steps', factory: 'ui-local', step: 'toggle-steps' })
		).toMatchObject({ kind: 'local-toggle' });
		expect(
			classifyV7Action({ prop: 'changeHistory', label: 'Change history', factory: 'ui-local', step: 'select-tab' })
		).toMatchObject({ kind: 'local-toggle' });

		// Disabled (no web operation) with plain-English reason
		const review = classifyV7Action({ prop: 'review', label: 'Review', factory: 'ui-local', step: 'open-native' });
		expect(review.kind).toBe('disabled');
		expect(review.disabledReason).toContain('Face ID');

		const chief = classifyV7Action({ prop: 'chiefOfStaff', label: 'Chief of Staff', factory: 'ui-local', step: 'chiefOfStaff' });
		expect(chief.kind).toBe('disabled');
		expect(chief.disabledReason).toMatch(/not available in preview/i);
	});

	test('buildV7PageActionPlan wires operations, filters, toggles, and disabled reasons cleanly with zero dead buttons', async () => {
		const { buildV7PageActionPlan } = await import(
			'../src/commands/development-tooling/factory-command/v7PreviewActions'
		);
		const plan = buildV7PageActionPlan([
			{ prop: 'all', label: 'All', factory: 'ReadScheduled', step: 'read-scheduled', apiRequest: 'GET /api/scheduled' },
			{ prop: 'tracker', label: 'Tracker', factory: 'ReadScheduled', step: 'read-scheduled', apiRequest: 'GET /api/scheduled' },
			{ prop: 'openChat', label: 'Open chat', factory: 'OpenAgentChat', step: 'open-agent-chat', apiRequest: 'POST /api/hub-home/chat' },
			{ prop: 'review', label: 'Review', factory: 'ui-local', step: 'open-native' }
		]);
		expect(plan.filters.map((f) => f.prop)).toEqual(['all', 'tracker']);
		expect(plan.operations.map((o) => o.prop)).toEqual(['openChat']);
		expect(plan.disabled).toEqual([
			{ prop: 'review', reason: 'Approve on iPhone with Face ID (not available in web preview)' }
		]);
	});
});
