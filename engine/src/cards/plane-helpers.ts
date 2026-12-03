/**
 * What the plane and phenomenon files (`cards/planes/`) share. A plane's
 * chaos ability, "Whenever chaos ensues" (rule 311.7), is the `chaos-ensues`
 * trigger event: it triggers on chaos ensuing from the planar die or from a
 * resolving spell or ability that says so, whoever caused it, and is
 * controlled by the planar controller, who controls the plane (901.6).
 */
export const CHAOS = { on: "event", event: "chaos-ensues", who: "any" } as const;
