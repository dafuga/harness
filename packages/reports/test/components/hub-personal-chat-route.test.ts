import { expect, test, vi } from 'vitest';
import { routeAgentChat } from '../../src/components/projects-sessions/hub-home/hubPersonalChatRoute';
import { trigger } from './hub-agents-personal.fixture';

function routes(over: { chief?: boolean; dock?: boolean } = {}) {
	return {
		liveIds: new Set(['cos', 'atlas']),
		chief: over.chief ? vi.fn() : undefined,
		dock: { available: Boolean(over.dock), open: vi.fn() },
		open: vi.fn(),
		stored: vi.fn()
	};
}

test('the Chief of Staff card opens the Chief of Staff chat where the page has one', () => {
	const web = routes({ chief: true, dock: true });
	routeAgentChat('cos', trigger, web);
	expect(web.chief).toHaveBeenCalledWith(trigger);
	expect(web.dock.open).not.toHaveBeenCalled();
	expect(web.stored).not.toHaveBeenCalled();
});

test('another live agent opens in the chat dock, and without a dock in the Agents view', () => {
	const docked = routes({ chief: true, dock: true });
	routeAgentChat('atlas', trigger, docked);
	expect(docked.dock.open).toHaveBeenCalledWith('atlas');
	expect(docked.open).not.toHaveBeenCalled();
	const plain = routes({ chief: true });
	routeAgentChat('atlas', trigger, plain);
	expect(plain.open).toHaveBeenCalledWith('agents', 'atlas');
	expect(plain.stored).not.toHaveBeenCalled();
});

test('on the Mac and iPhone the Chief of Staff card opens the Agents view on its chat', () => {
	const native = routes();
	routeAgentChat('cos', trigger, native);
	expect(native.open).toHaveBeenCalledWith('agents', 'cos');
	expect(native.stored).not.toHaveBeenCalled();
});

test('a live agent opened without a trigger never falls back to the stored chat', () => {
	const web = routes({ chief: true });
	routeAgentChat('cos', undefined, web);
	expect(web.open).toHaveBeenCalledWith('agents', 'cos');
	expect(web.stored).not.toHaveBeenCalled();
});

test('a stored person or personal agent opens its own chat', () => {
	const web = routes({ chief: true, dock: true });
	routeAgentChat('dad', trigger, web);
	expect(web.stored).toHaveBeenCalledWith('dad');
	expect(web.dock.open).not.toHaveBeenCalled();
	expect(web.open).not.toHaveBeenCalled();
});
