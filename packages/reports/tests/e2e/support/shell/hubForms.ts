/**
 * `use:enhance` for the real Hub forms in the isolated fixture. There is no form action to post
 * to, so a submit stays on the page.
 */
export function enhance(form: HTMLFormElement) {
	const stay = (event: Event) => event.preventDefault();
	form.addEventListener('submit', stay);
	return { destroy: () => form.removeEventListener('submit', stay) };
}
