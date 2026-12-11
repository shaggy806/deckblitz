/**
 * Who runs a room: the host. Only the host sizes the table, fills and
 * re-decks bot seats, starts the game, and sets how fast bots play — the
 * things that shape the table for everyone, which used to be open to anyone
 * who happened to be connected.
 *
 * **Who it is.** Whoever created the room. `create-room` carries a
 * `hostToken` the creating tab keeps in `sessionStorage`, and a `join-room`
 * presenting that token binds its connection as the host — so a refresh or a
 * reconnect keeps the role, and the host needn't have claimed a seat.
 *
 * **When they're gone.** A room shouldn't be stuck because its creator closed
 * the tab. While the host isn't connected, the role goes to whoever is in the
 * host's seat (below), else the first connected human seat in seating order;
 * it returns to the creator the moment they reconnect. Nothing is stored for the fallback, so there's no hand-off
 * to get out of sync. With nobody eligible at all (no host token, nobody
 * seated — scripts and tests), no one is excluded.
 *
 * **The host's seat** (2026-12-11). The role also goes with the seat the host
 * sat in, found by its token: a creator whose tab was closed, back in a new
 * one by the seat the browser kept (no host token there), is the host again
 * rather than whoever sits first; and a creator's seat taken over by another
 * device (`Room.takeOverSeat`) takes the role along, as a table's does, so the
 * tab put out of it only watches. The host's own connection still holds the
 * role while nobody else is in that seat.
 *
 * Shared by `PendingRoom` and `Room`, and carried across promotion, so the
 * host of the waiting room is the host of the game.
 */

import type { Connection } from "./room.js";

/** A human seat as the role reads it: who is in it, and the token it's held by. */
export interface HostSeat {
  readonly connection: Connection | null;
  readonly clientToken?: string | null;
}

export class HostRole {
  private readonly token: string | null;
  private connection: Connection | null = null;
  /** The token of the seat the host last sat in, else null. */
  private seatToken: string | null = null;

  constructor(token: string | null) {
    this.token = token;
  }

  /** Binds `connection` as the host if it presents the host token. */
  bind(connection: Connection, token: string | undefined): void {
    if (this.token !== null && token === this.token) this.connection = connection;
  }

  /** Forgets `connection` if it was the host's. */
  drop(connection: Connection): void {
    if (this.connection === connection) this.connection = null;
  }

  /** The host's seat now holds `to` where it held `from`: taken over by
   * another device (`Room.takeOverSeat`). */
  retoken(from: string, to: string): void {
    if (this.seatToken === from) this.seatToken = to;
  }

  /** The connection holding the role right now, given the room's human seats
   * in seating order — or `null` when nobody is eligible. */
  current(humanSeats: readonly HostSeat[]): Connection | null {
    if (this.connection !== null) {
      const sat = humanSeats.find((s) => s.connection === this.connection);
      if (sat?.clientToken != null) this.seatToken = sat.clientToken;
    }
    const own = this.seatToken === null ? undefined : humanSeats.find((s) => s.clientToken === this.seatToken);
    const inOwn = own?.connection ?? null;
    if (this.connection !== null && (inOwn === null || inOwn === this.connection)) return this.connection;
    if (inOwn !== null) return inOwn;
    return humanSeats.find((s) => s.connection !== null)?.connection ?? null;
  }

  /** Whether `connection` may take a host-only action. */
  allows(connection: Connection, humanSeats: readonly HostSeat[]): boolean {
    const host = this.current(humanSeats);
    return host === null || host === connection;
  }

  /** The unseated host's connection, if the host hasn't claimed a seat —
   * so the waiting room still keeps them up to date. */
  unseatedConnection(
    seats: readonly { readonly connection: Connection | null }[],
  ): Connection | null {
    const host = this.connection;
    if (host === null || seats.some((s) => s.connection === host)) return null;
    return host;
  }
}
