import { json, type RequestHandler } from '@sveltejs/kit';

const VALID_CATEGORIES = new Set(['bug', 'design', 'idea']);

export const POST: RequestHandler = async ({ request }) => {
	let body: Record<string, unknown>;
	try {
		body = (await request.json()) as Record<string, unknown>;
	} catch {
		return json({ ok: false, error: 'Invalid JSON body.' }, { status: 400 });
	}
	const note = typeof body.note === 'string' ? body.note.trim() : '';
	const category = typeof body.category === 'string' ? body.category : '';
	const route = typeof body.route === 'string' ? body.route : '/';
	if (!note) {
		return json({ ok: false, error: 'Feedback note is required.' }, { status: 400 });
	}
	if (!VALID_CATEGORIES.has(category)) {
		return json({ ok: false, error: 'Invalid feedback category.' }, { status: 400 });
	}
	return json(
		{
			ok: true,
			id: `fb_${Date.now().toString(36)}`,
			receivedAt: new Date().toISOString(),
			category,
			route
		},
		{ status: 201 }
	);
};
