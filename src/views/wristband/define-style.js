// How a wristband style is defined. A style is a name, one line about who it suits, and a configuration.
// The presets have a fixed configuration. The custom style takes the configuration the runner chose
// (ctx.custom, from the view settings). Both build the strip with the same builder.
import { buildBand } from './band-builder.js';

/**
 * A style with a fixed configuration.
 * declared: the smallest type the style guarantees, { minPt, minTimePt }. A test holds the builder to it.
 * forCourse(config, course) is optional: it adapts the configuration to the course (the minimal band lists other km on
 * another course). Without a course in the context, configFor gives the configuration as it is.
 */
export function definePreset({ id, name, purpose, config, declared, forCourse = null }) {
  const configFor = (ctx) => (forCourse && ctx?.course ? forCourse(config, ctx.course) : config);
  return {
    id,
    name,
    purpose,
    config,
    declared,
    configFor,
    layout: (ctx) => buildBand(ctx, configFor(ctx), { styleId: id }),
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
