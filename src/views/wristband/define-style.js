// How a wristband style is defined. A style is a name, one line about who it suits, and a configuration.
// The presets have a fixed configuration. The custom style takes the configuration the runner chose
// (ctx.custom, from the view settings). Both build the strip with the same builder.
import { buildBand } from './band-builder.js';

/**
 * A style with a fixed configuration.
 * declared: the smallest type the style guarantees, { minPt, minTimePt }. A test holds the builder to it.
 */
export function definePreset({ id, name, purpose, config, declared }) {
  return {
    id,
    name,
    purpose,
    config,
    declared,
    configFor: () => config,
    layout: (ctx) => buildBand(ctx, config, { styleId: id }),
  };
}

/** The style the runner configures: its configuration is ctx.custom. */
export function defineCustom({ id, name, purpose }) {
  return {
    id,
    name,
    purpose,
    config: null,
    declared: null,
    configFor: (ctx) => ctx.custom,
    layout: (ctx) => buildBand(ctx, ctx.custom, { styleId: id }),
  };
}
