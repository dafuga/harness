import { describe, expect, test, vi } from 'vitest';
import { routeAgentChat } from '../../src/components/projects-sessions/hub-home/hubPersonalChatRoute';

const trigger = {} as HTMLElement;

describe('routeAgentChat', () => {
	test('routes Chief of Staff to the real Chief of Staff dialog when live', () => {
		const chief = vi.fn();
		const dock = { available: true, open: vi.fn() };
		const open = vi.fn();
		const stored = vi.fn();
		routeAgentChat('cos', trigger, { liveIds: new Set(['cos']), chief, dock, open, stored });
		expect(chief).toHaveBeenCalledExactlyOnceWith(trigger);
		expect(dock.open).not.toHaveBeenCalled();
		expect(stored).not.toHaveBeenCalled();
	});

	test('routes other live agents to the chat dock when available, else Agents section', () => {
		const dock = { available: true, open: vi.fn() };
		const open = vi.fn();
		const stored = vi.fn();
		routeAgentChat('harness', trigger, { liveIds: new Set(['harness']), dock, open, stored });
		expect(dock.open).toHaveBeenCalledExactlyOnceWith('harness');
		expect(open).not.toHaveBeenCalled();
		routeAgentChat('harness', trigger, {
			liveIds: new Set(['harness']),
			dock: { available: false, open: vi.fn() },
			open,
			stored
		});
		expect(open).toHaveBeenCalledExactlyOnceWith('agents', 'harness');
	});

	test('routes stored personal agents to the stored chat overlay', () => {
		const stored = vi.fn();
		routeAgentChat('dad', trigger, {
			liveIds: new Set(['cos']),
			dock: { available: true, open: vi.fn() },
			open: vi.fn(),
			stored
		});
		expect(stored).toHaveBeenCalledExactlyOnceWith('dad');
	});
});
