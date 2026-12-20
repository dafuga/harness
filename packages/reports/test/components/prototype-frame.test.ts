import { expect, test, vi } from 'vitest';
import {
	connectFrame,
	previewDocument
} from '../../src/lib/projects-sessions/hub-home/prototypeFrame';

test('runs the bridge only inside compare and keeps sandbox policy before any script', () => {
	const html = '<!doctype html><html><body>Example</body></html>';
	expect(previewDocument(html, false)).not.toContain('hub-compare');
	const doc = previewDocument(html, true);
	expect(doc).toMatch(/^<!doctype html><meta http-equiv="Content-Security-Policy"/);
	expect(doc).toContain("connect-src 'none'");
	expect(doc.indexOf('hub-compare')).toBeLessThan(doc.indexOf('Example'));
});

test('uses a dedicated frame port and accepts only a bounded route or scroll fraction', async () => {
	const receive = vi.fn();
	let remote!: MessagePort;
	const close = connectFrame(
		{
			postMessage: (_, __, ports) => {
				remote = ports[0] as MessagePort;
			}
		},
		receive
	);
	for (const message of [
		{ page: '//host' },
		{ page: '?sensitive' },
		{ scroll: 2 },
		{ scroll: NaN },
		{ scroll: -1 },
		{ page: 'home', secret: true },
		null,
		{ page: 'a'.repeat(120) }
	])
		remote.postMessage(message);
	remote.postMessage({ page: 'home' });
	remote.postMessage({ scroll: 0.25 });
	await vi.waitFor(() => expect(receive).toHaveBeenCalledTimes(2));
	expect(receive.mock.calls).toEqual([[{ page: 'home' }], [{ scroll: 0.25 }]]);
	close.dispose();
	remote.close();
});

test('player navigation and scroll work in both directions without mirroring a scroll back', async () => {
	const { runInNewContext } = await import('node:vm');
	const dispatch = new EventTarget();
	const parent = {};
	const location = { hash: '' };
	const history = { replaceState: vi.fn() };
	const viewport = { scrollHeight: 1000, clientHeight: 400, scrollTop: 150 };
	const events = new Map<string, (e: unknown) => void>();
	const doc = { querySelector: () => null, querySelectorAll: () => [], scrollingElement: viewport };
	const script = previewDocument('', true).split('<script>')[1].split('</script>')[0];
	runInNewContext(script, {
		parent,
		document: doc,
		location,
		history,
		addEventListener: (name: string, handler: (e: unknown) => void) => events.set(name, handler),
		dispatchEvent: dispatch.dispatchEvent.bind(dispatch)
	});
	const port = { postMessage: vi.fn(), onmessage: null as null | ((e: unknown) => void) };
	const connect = events.get('message')!;
	connect({ source: {}, data: 'hub-compare', ports: [port] });
	expect(port.onmessage).toBeNull();
	history.replaceState(null, '', '#settings/details');
	connect({ source: parent, data: 'hub-compare', ports: [port] });
	expect(port.postMessage).toHaveBeenCalledWith({ page: 'settings' });
	events.get('scroll')!({ target: doc });
	expect(port.postMessage).toHaveBeenLastCalledWith({ scroll: 0.25 });
	port.onmessage!({ data: { page: 'home' } });
	expect(location.hash).toBe('home');
	port.onmessage!({ data: { scroll: 0.5 } });
	expect(viewport.scrollTop).toBe(300);
	events.get('scroll')!({ target: doc });
	expect(port.postMessage).toHaveBeenCalledTimes(2);
});
