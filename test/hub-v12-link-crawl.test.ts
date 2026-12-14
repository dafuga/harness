import { createServer } from 'node:http';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { runV12LinkCrawl } from '../packages/hub/scripts/verify-v12-link-crawl';

let server: ReturnType<typeof createServer>;
let baseUrl = '';

const FACTORY_IDS = Array.from({ length: 41 }, (_, i) => `Factory${i + 1}`);

function renderSpaHtml(): string {
	return `<!doctype html><html><head><meta charset="utf-8"><title>v12 stub</title></head><body>
<div data-part="HubPagesShell">
  <nav>
    <a href="/home">Home</a>
    <a href="/tasks">Tasks</a>
    <a href="/projects">Projects</a>
    <a href="/settings">Settings</a>
  </nav>
  <button id="cos-btn" type="button">Chief</button>
  <div id="cos-dialog" role="dialog" style="display:none">
    <p>Sample mode: nothing sent</p>
    <button id="cos-close" type="button" aria-label="Close Chief">Close</button>
  </div>
  <main id="view"></main>
</div>
<script>
const FACTORIES = ${JSON.stringify(FACTORY_IDS)};
const view = document.getElementById('view');
function render(path) {
  if (path === '/projects') {
    view.innerHTML = '<h1>Projects</h1><a href="/projects/harness/factories">Factories</a>';
  } else if (path === '/projects/harness/factories') {
    view.innerHTML = '<h1>Factories</h1>' + FACTORIES.map(f => '<a href="/projects/harness/factories/' + f + '">' + f + '</a>').join(' ');
  } else if (path.startsWith('/projects/harness/factories/')) {
    const id = path.split('/').pop();
    view.innerHTML = '<a href="/projects/harness/factories">← Factories</a><h1>' + id + '</h1><p>Factory detail for ' + id + '</p>';
  } else if (path === '/settings') {
    view.innerHTML = '<h1>Settings</h1><p>Coming soon in live mode.</p>';
  } else if (path === '/tasks') {
    view.innerHTML = '<h1>Tasks</h1><p>Synthetic tasks list.</p>';
  } else {
    view.innerHTML = '<h1>Home</h1><p>Sample mode preview.</p>';
  }
}
document.addEventListener('click', (e) => {
  const a = e.target.closest('a[href]');
  if (a && a.getAttribute('href').startsWith('/')) {
    e.preventDefault();
    history.pushState({}, '', a.getAttribute('href'));
    render(location.pathname);
  }
});
window.addEventListener('popstate', () => render(location.pathname));
document.getElementById('cos-btn').addEventListener('click', () => {
  document.getElementById('cos-dialog').style.display = 'block';
});
document.getElementById('cos-close').addEventListener('click', () => {
  document.getElementById('cos-dialog').style.display = 'none';
});
render(location.pathname);
</script></body></html>`;
}

beforeAll(async () => {
	server = createServer((_req, res) => {
		res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
		res.end(renderSpaHtml());
	});
	await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
	const addr = server.address() as { port: number };
	baseUrl = `http://127.0.0.1:${addr.port}`;
});

afterAll(async () => {
	server.closeAllConnections?.();
	await new Promise<void>((resolve) => server.close(() => resolve()));
});

test('verify-v12-link-crawl crawls all 41 factory tiles, direct GET 200 on every href, middle-click tab, coming-soon, back links, CoS open/close, and browser Back with 0 writes', async () => {
	const report = await runV12LinkCrawl(baseUrl, { minFactories: 41 });
	expect(report.ok).toBe(true);
	expect(report.factoryTilesVisited).toBe(41);
	expect(report.directGetChecked).toBeGreaterThanOrEqual(45);
	expect(report.middleClickOk).toBe(true);
	expect(report.comingSoonPages).toContain('/settings');
	expect(report.backLinksChecked).toBeGreaterThanOrEqual(1);
	expect(report.cosWidgetOk).toBe(true);
	expect(report.browserBackOk).toBe(true);
	expect(report.shellReloads).toBe(0);
	expect(report.writeRequests).toEqual([]);
	expect(report.faults).toEqual([]);
}, 60_000);

test('verify-v12-link-crawl fails as a hard fault when any rendered href returns 404 on direct GET', async () => {
	const badServer = createServer((req, res) => {
		if (req.url === '/needs-you') {
			res.writeHead(404, { 'content-type': 'text/plain' });
			res.end('Not Found');
			return;
		}
		res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
		res.end(`<!doctype html><html><body><nav><a href="/preview/home">Home</a></nav><main><h1>Home</h1><a href="/needs-you">Open inbox</a></main><button>Chief</button><div role="dialog" style="display:none"><button aria-label="Close">Close</button></div></body></html>`);
	});
	await new Promise<void>((resolve) => badServer.listen(0, '127.0.0.1', () => resolve()));
	const port = (badServer.address() as { port: number }).port;
	try {
		const report = await runV12LinkCrawl(`http://127.0.0.1:${port}`, { minFactories: 0 });
		expect(report.ok).toBe(false);
		expect(report.faults.some((f) => f.area === 'direct-get' && f.url.endsWith('/needs-you') && f.detail.includes('HTTP 404'))).toBe(true);
	} finally {
		badServer.closeAllConnections?.();
		await new Promise<void>((resolve) => badServer.close(() => resolve()));
	}
}, 30_000);
