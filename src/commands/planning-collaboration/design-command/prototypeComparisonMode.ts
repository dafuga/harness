// The approved Hub bundle predates data-design-only. Retain its specific controls
// until the next prototype and the Hub both declare the marker.
export const comparisonCss = `
[data-design-only]:not([data-design-only="false"]),
.made[aria-label="How this page is made"],
.page-contracts,
#pvlb,
[data-m~="LabelOverlayToggle"],
[data-part="LabelOverlayToggle"],
[data-a="pvlbl"],
button.mut:is([data-a="part:Harness:AppPage"],[data-a="part:Harness:PrototypePage"]) {
	display:none !important;
}`;
