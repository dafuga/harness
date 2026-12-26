declare module 'virtual:harness-views' {
	import type { Component } from 'svelte';
	const views: Record<string, Component<{ vm: Record<string, unknown> }>>;
	export default views;
}
