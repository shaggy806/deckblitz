// A move in words for a reader of a game log: `describeMove`'s text, and for
// the answers it only names by kind ("scry", "choose-creature-type",
// "choose-from-zone", "assign-combat-damage") the answer itself, read off the
// action's own fields with every object id turned into its card's name. A
// log line that says a question was answered but not how can't be judged.

const MAX = 170;

/** @param E the engine build's exports (`describeMove`). */
export function describeAnswer(E, state, action, registry) {
  const text = E.describeMove(state, action, registry);
  if (text !== action.type) return text;
  const show = (value) => {
    if (Array.isArray(value)) return `[${value.map(show).join(", ")}]`;
    if (value !== null && typeof value === "object") {
      return `{${Object.entries(value).map(([k, v]) => `${k}: ${show(v)}`).join(", ")}}`;
    }
    const object = typeof value === "string" || typeof value === "number" ? state.objects[value] : undefined;
    return object?.cardName ?? String(value);
  };
  const parts = Object.entries(action)
    .filter(([key, value]) => key !== "type" && key !== "player" && value !== undefined)
    .map(([key, value]) => `${key}: ${show(value)}`);
  const whole = parts.length === 0 ? action.type : `${action.type} — ${parts.join(", ")}`;
  return whole.length > MAX ? `${whole.slice(0, MAX - 1)}…` : whole;
}
