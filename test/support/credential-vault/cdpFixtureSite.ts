import { createHash } from 'node:crypto';
import { createServer, type Server } from 'node:http';

export function sha256(value: string): string {
	return createHash('sha256').update(value, 'utf8').digest('hex');
}

const SIGNUP_HTML = `<!doctype html><html><body>
<form id="signup">
  <input id="email" type="text" value="nudge@example.test" />
  <input id="pwd" type="password" autocomplete="new-password" />
  <input id="confirm" type="password" autocomplete="new-password" />
  <button id="submit" type="submit">Create</button>
</form><div id="events">0</div>
<script>
  let count = 0;
  for (const id of ['pwd', 'confirm']) {
    document.getElementById(id).addEventListener('input', () => {
      document.getElementById('events').textContent = String(++count);
    });
  }
  document.getElementById('signup').addEventListener('submit', async (e) => {
    e.preventDefault();
    await fetch('/api/signup', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: document.getElementById('pwd').value, confirm: document.getElementById('confirm').value }) });
    document.body.dataset.submitted = 'signup';
  });
</script></body></html>`;

const LOGIN_HTML = `<!doctype html><html><body>
<form id="login"><input id="pwd" type="password" autocomplete="current-password" /><button id="submit" type="submit">Sign in</button></form>
<script>
  document.getElementById('login').addEventListener('submit', async (e) => {
    e.preventDefault();
    await fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: document.getElementById('pwd').value }) });
    document.body.dataset.submitted = 'login';
  });
</script></body></html>`;

export async function startFixtureSite(closers: (() => Promise<void>)[]) {
	const received: { signupDigest?: string; confirmMatched?: boolean; loginDigest?: string } = {};
	const server: Server = createServer((req, res) => {
		if (req.url === '/signup') {
			res.writeHead(200, { 'Content-Type': 'text/html' }).end(SIGNUP_HTML);
			return;
		}
		if (req.url === '/login') {
			res.writeHead(200, { 'Content-Type': 'text/html' }).end(LOGIN_HTML);
			return;
		}
		const chunks: Buffer[] = [];
		req.on('data', (c: Buffer) => chunks.push(c));
		req.on('end', () => {
			const data = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}') as {
				password?: string;
				confirm?: string;
			};
			if (req.url === '/api/signup') {
				received.signupDigest = sha256(data.password ?? '');
				received.confirmMatched = Boolean(data.password) && data.password === data.confirm;
			}
			if (req.url === '/api/login') received.loginDigest = sha256(data.password ?? '');
			res.writeHead(200, { 'Content-Type': 'application/json' }).end('{"ok":true}');
		});
	});
	await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
	const addr = server.address();
	const port = typeof addr === 'object' && addr ? addr.port : 0;
	closers.push(() => new Promise((resolve) => server.close(() => resolve())));
	return { port, received };
}
