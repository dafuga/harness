export const DESIGN_MODE_QUERY_PARAM = 'design';
export const DESIGN_MODE_HASH = 'design';

const DESIGN_ONLY_SELECTORS = [
	'button[data-a="dlg:proto"]:not([data-design-only="false"])',
	'[data-design-only]:not([data-design-only="false"])',
	'.made[aria-label="How this page is made"]',
	'.page-contracts',
	'#pvlb',
	'[data-m~="LabelOverlayToggle"]',
	'[data-part="LabelOverlayToggle"]',
	'[data-a="pvlbl"]',
	'button.mut:is([data-a="part:Harness:AppPage"],[data-a="part:Harness:PrototypePage"])'
].join(',\n');

// The approved Hub bundle predates data-design-only. Retain its specific controls
// until the next prototype and the Hub both declare the marker.
export const comparisonCss = `
${DESIGN_ONLY_SELECTORS} {
	display:none !important;
}`;

// Design-only controls are hidden by default in all prototypes and shown only
// when ?design=1 or #design is present (or toggled on by the Hub preview header).
export const prototypeDesignModeCss = `
:root:not([data-design-mode="1"]) :is(${DESIGN_ONLY_SELECTORS.replaceAll('\n', '')}){display:none!important}`;

export const staticDesignModeStyle = `:root:not(:has(#design:target)) :is(${DESIGN_ONLY_SELECTORS}) {display:none!important}`;

export const prototypeDesignModeScript = `(()=>{const r=document.documentElement;const sync=()=>{if(r.dataset.designModeHost==='1'){r.dataset.designMode='1';return}const on=new URLSearchParams(location.search).get('design')==='1'||/(?:^|#|&)design(?:=1|$|&|\\/)/i.test(location.hash);if(on)r.dataset.designMode='1';else delete r.dataset.designMode};sync();addEventListener('hashchange',sync)})();`;

export function isDesignModeUrl(search: string, hash: string): boolean {
	return (
		new URLSearchParams(search).get(DESIGN_MODE_QUERY_PARAM) === '1' ||
		/(?:^|#|&)design(?:=1|$|&|\/)/i.test(hash)
	);
}
