// Feedback travels exclusively over the linked Mac connection. Never read a posted body.
export const POST = () =>
	new Response(null, {
		status: 410,
		headers: { 'Cache-Control': 'no-store' }
	});
