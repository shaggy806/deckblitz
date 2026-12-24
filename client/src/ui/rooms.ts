import type { VisibleObject } from 'engine/client'

/**
 * What a Room (rule 709.5) is called on a battlefield tile: the door or doors
 * it has unlocked — a locked door's name isn't the permanent's — with a lock
 * drawn for one still locked (`lock: 'after'`); the whole card's name,
 * locked, when neither door is (`lock: 'before'`). `null` for anything that
 * isn't a Room on the battlefield. `text` is the label in words, for a
 * tooltip.
 */
export function roomLabel(
  obj: VisibleObject,
): { readonly name: string; readonly lock: 'before' | 'after' | null; readonly text: string } | null {
  const doors = obj.doors
  if (doors === undefined) return null
  const open = doors.filter((d) => d.unlocked)
  // A Copy Enchantment that's a copy of one is called what it copies.
  const room = obj.copyOf ?? obj.cardName
  if (open.length === doors.length) return { name: room, lock: null, text: room }
  if (open.length === 0) return { name: room, lock: 'before', text: `${room} (locked)` }
  const name = open.map((d) => d.name).join(' // ')
  return { name, lock: 'after', text: `${name} (a door locked)` }
}
