// The ids of the wristband styles, in display order. The id list lives apart from the style modules
// (styles/index.js) so that code which only needs to validate or carry a style id, like the 3D page keeping
// the inputs it passes back to the info page, does not load every style layout. A test keeps this list
// equal to the registry. A link that names a style that is not in the list (a removed one) gets the default.
export const STYLE_IDS = ['key-points', 'every-km', 'minimal', 'custom'];
export const DEFAULT_STYLE_ID = STYLE_IDS[0];
export const CUSTOM_STYLE_ID = 'custom';
