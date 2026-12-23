import type { ObjectId, PlayerView, VisibleObject } from 'engine/client'
import { realId } from '../game/stackMembers.ts'
import { faceDownLabel } from './faceDown.ts'
import { roomLabel } from './rooms.ts'

/** `name`, or, for a token whose maker set its size ("X/X Dinosaur Token
 * (Trample)", Ghalta and Mavren's), that name with the size it has. */
export const withItsSize = (name: string, o: Pick<VisibleObject, 'power' | 'toughness'>): string =>
  name.startsWith('X/X ') && o.power !== null && o.toughness !== null
    ? `${o.power}/${o.toughness} ${name.slice('X/X '.length)}`
    : name

/**
 * What a permanent, a spell or a card is called wherever the page names it —
 * on its tile, on the stack, in a banner or a menu about it. That's what it
 * is now, not which card it really is: the name an effect gave it, else the
 * card it's a copy of (a Clone of Serra Angel is Serra Angel), else the face
 * that's up; a Room by its unlocked doors, and a face-down permanent by what
 * its viewer may know of it.
 *
 * The History doesn't ask it: a line there keeps the card's true identity
 * (`nameInView`), since it's read long after the copy is over.
 */
export function shownName(o: VisibleObject): string {
  return faceDownLabel(o) ?? roomLabel(o)?.name ?? withItsSize(o.name ?? o.copyOf ?? o.faceName ?? o.cardName, o)
}

/** Names by id: `shownName` for an object on `view` (a member id of a token
 * stack is its stack, game/stackMembers.ts), and whatever `otherwise` says
 * for anything else (a plane, an emblem, a token that's gone). */
export const namesOn =
  (view: PlayerView | null, otherwise: (id: ObjectId) => string) =>
  (id: ObjectId): string => {
    const o = view?.objects[realId(id)]
    return o === undefined ? otherwise(id) : shownName(o)
  }
