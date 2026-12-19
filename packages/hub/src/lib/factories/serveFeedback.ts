import { json } from '@sveltejs/kit';
import type { HubApiFactoryEvent } from './hubApiFactoryDispatch.types';

const VALID_CATEGORIES = new Set(['bug', 'design', 'idea']);

/** FeedbackFactory handler: validates and acknowledges Hub feedback submissions. */
export async function serveFeedback({ request }: HubApiFactoryEvent): Promise<Response> {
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
}
