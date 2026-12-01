export const MOUNT_SCRIPT = '/__contract_case_mount.js';

export const OBSERVED_ACTIONS = [
	'click',
	'input',
	'change',
	'keydown',
	'submit',
	'pointerdown',
	'drop'
];

export const MOUNT_SOURCE = `
import {mount, tick} from 'svelte';
import {SvelteMap} from 'svelte/reactivity';
globalThis.contractCalls = {};
globalThis.contractBound = {};
const bound = new SvelteMap();
const place = (props, path, value) => {
  const keys = path.split('.');
  let owner = props;
  for (const key of keys.slice(0, -1)) owner = owner[key] ??= {};
  owner[keys.at(-1)] = value;
};
// Mount failures are kept as real objects so their class can be checked in the page.
globalThis.__contractMount = async (spec) => {
  try {
    await mountCase(spec);
  } catch (error) {
    (globalThis.__contractErrors ??= []).push(error);
    throw error;
  }
};
const mountCase = async ({file, props, callbacks = [], returns = {}, resolves = {}, rejects = {}, pending = [], snippets = {}, bindings = []}) => {
  const module = await import(/* @vite-ignore */ file);
  globalThis.__contractModule = module;
  const Component = module.default;
  const answers = [returns, resolves, rejects].flatMap((given) => Object.keys(given));
  for (const name of new Set([...callbacks, ...answers, ...pending])) {
    globalThis.contractCalls[name] = [];
    place(props, name, (...args) => {
      const safe = args.map((arg) => arg instanceof Event ? {type: arg.type, defaultPrevented: arg.defaultPrevented} : arg);
      globalThis.contractCalls[name].push(safe);
      if (pending.includes(name)) return new Promise(() => {});
      if (name in rejects) return Promise.reject(new Error(rejects[name]));
      return name in resolves ? Promise.resolve(resolves[name]) : returns[name];
    });
  }
  for (const [name, html] of Object.entries(snippets))
    place(props, name, (anchor, ...given) => {
      const holder = document.createElement('template');
      holder.innerHTML = html;
      for (const element of holder.content.querySelectorAll('[data-contract-call]'))
        element.addEventListener('click', () => {
          const args = JSON.parse(element.dataset.contractArgs ?? '[]');
          const sent = args.map((arg) => arg === '$element' ? element : arg ?? undefined);
          given[0]?.()[element.dataset.contractCall](...sent);
        });
      anchor.before(holder.content);
    });
  for (const name of new Set([...Object.keys(props), ...bindings])) {
    const record = bindings.includes(name);
    const set = (value) => { bound.set(name, value); if (record) globalThis.contractBound[name] = value; };
    set(props[name]);
    Object.defineProperty(props, name, {enumerable: true, get: () => bound.get(name), ...(record ? {set} : {})});
  }
  globalThis.contractSetProp = async (path, value) => {
    const [top, ...rest] = path.split('.');
    const copy = (node, keys) => keys.length ? {...node, [keys[0]]: copy(node?.[keys[0]], keys.slice(1))} : value;
    bound.set(top, copy(bound.get(top), rest));
    await tick();
  };
  mount(Component, {target: document.querySelector('#contract-target'), props});
  await tick();
};
`;
