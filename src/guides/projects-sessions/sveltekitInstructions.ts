// @harness-uid u_b4ohpnzx22
export const sveltekitInstructionLines: readonly string[] = [
	'Svelte 5 runes: use $state, $derived, $effect, $props and $bindable with TypeScript; render child content via {@render children()} snippets instead of legacy export let, $: or <slot>.',
	'Routes: define pages and layouts under src/routes/ using file-system routing, dynamic [param] segments and (group) route groups that organize files without changing URLs.',
	'+page and +server: put page UI in +page.svelte, page data and form actions in +page.ts/+page.server.ts, shared layouts in +layout.svelte/+layout.ts, and HTTP API endpoints in +server.ts exporting GET/POST/PUT/PATCH/DELETE handlers returning json() or Response.',
	'Load functions: type load functions with PageLoad, PageServerLoad, LayoutLoad or LayoutServerLoad from ./$types, call the event fetch argument instead of global fetch, and keep secrets, databases and private adapters inside .server.ts modules only.',
	'Adapter: configure the deployment adapter in svelte.config.js (@sveltejs/adapter-auto by default, or node/static/cloudflare; static builds export const prerender = true in src/routes/+layout.ts) alongside preprocess: [atomicComponents(), vitePreprocess()].',
	'Test commands: run bun run test (or bun x vitest run) for unit tests in test/**/*.test.ts, bun run check (svelte-kit sync && svelte-check) for typechecking, bun x playwright test for E2E specs in tests/e2e/, and bun run build to verify production bundling.'
];

export const sveltekitFrameworkInstructions: string = [
	'# SvelteKit Framework Instructions',
	'',
	'Active Harness framework profile: `sveltekit`.',
	'',
	'## Svelte 5 Runes',
	'- Use Svelte 5 runes (`$state`, `$derived`, `$effect`, `$props`, `$bindable`) with `<script lang="ts">`.',
	'- Accept and render child snippets with `{@render children()}`; do not use legacy `export let`, `$:` reactive statements, or `<slot>`.',
	'',
	'## Routes, +page and +server',
	'- Place routes under `src/routes/`; use `(group)` folders for feature organization without altering public URLs and `[param]` folders for dynamic segments.',
	'- Use `+page.svelte` for route UI, `+layout.svelte` for shared chrome, and `+page.ts` / `+page.server.ts` for data loading and form actions.',
	'- Implement JSON/HTTP API endpoints in `src/routes/api/<name>/+server.ts` exporting typed `GET`, `POST`, `PUT`, `PATCH`, or `DELETE` handlers returning `json(...)` or `Response`.',
	'',
	'## Load Functions',
	'- Type load functions with `PageLoad`, `PageServerLoad`, `LayoutLoad`, or `LayoutServerLoad` from `./$types`.',
	'- Always use the `fetch` provided in the load event rather than global `fetch`.',
	'- Keep secrets, filesystem I/O, and database adapters exclusively in `.server.ts` files.',
	'',
	'## Adapter and Config',
	'- Configure the target adapter in `svelte.config.js` (`@sveltejs/adapter-auto` by default, or `node`, `static`, `cloudflare`).',
	'- For `@sveltejs/adapter-static`, export `const prerender = true` in `src/routes/+layout.ts`.',
	'- Keep `preprocess: [atomicComponents(), vitePreprocess()]` in `svelte.config.js`.',
	'',
	'## Test Commands',
	'- Unit tests (`test/**/*.test.ts`): `bun run test` or `bun x vitest run`.',
	'- Typecheck: `bun run check` (`svelte-kit sync && svelte-check`).',
	'- E2E browser tests (`tests/e2e/`): `bun x playwright test`.',
	'- Production build: `bun run build`.'
].join('\n');
