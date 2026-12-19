/**
 * Groups register entries by person and works out "whose turn" it is.
 * Kept free of React and Amplify so it can be tested on its own.
 */

export interface PersonEntry {
  id: string;
  personName: string;
  place?: string | null;
  amount: number;
  direction?: "received" | "given" | null;
  eventName?: string | null;
  eventDate?: string | null;
  createdAt?: string | null;
}

export type Turn<E extends PersonEntry = PersonEntry> =
  /** They gave last: you owe a return gift. */
  | { kind: "yours"; lastReceived: E; suggested: number }
  /** You gave last (or only gave): nothing due from you. */
  | { kind: "theirs"; lastGiven: E }
  /** Nothing to compare (shouldn't happen for a person with entries). */
  | { kind: "none" };

export interface Person<E extends PersonEntry = PersonEntry> {
  key: string;
  /** Most recently used spelling of the name. */
  name: string;
  places: string[];
  entries: E[];
  received: number;
  given: number;
  lastActivity: string;
  turn: Turn<E>;
}

/** "Sharma  Ji" and "sharma ji" are the same person. */
export function personKey(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, " ");
}

/** Calendar date if known, else when it was typed in. ISO strings sort correctly as text. */
export function whenOf(entry: PersonEntry): string {
  return entry.eventDate ?? entry.createdAt?.slice(0, 10) ?? "";
}

/**
 * Shagun amounts customarily end in 1 (501, 1101, 2101): the extra rupee
 * keeps the gift from being a "round", final sum. Returning at least what you
 * received, ending in 1, is the polite default.
 */
export function suggestReturn(received: number): number {
  if (received <= 0) return 0;
  if (received % 10 === 1) return received; // 2101 -> 2101: already a shagun amount
  if (received % 100 === 0) return received + 1; // 2100 -> 2101
  return Math.ceil(received / 100) * 100 + 1; // 2150 -> 2201
}

function newestFirst(a: PersonEntry, b: PersonEntry): number {
  return whenOf(b).localeCompare(whenOf(a)) || (b.createdAt ?? "").localeCompare(a.createdAt ?? "");
}

export function turnFor<E extends PersonEntry>(entries: E[]): Turn<E> {
  const sorted = [...entries].sort(newestFirst);
  const lastReceived = sorted.find((e) => e.direction !== "given");
  const lastGiven = sorted.find((e) => e.direction === "given");

  if (lastReceived && (!lastGiven || newestFirst(lastReceived, lastGiven) < 0)) {
    return { kind: "yours", lastReceived, suggested: suggestReturn(lastReceived.amount) };
  }
  if (lastGiven) return { kind: "theirs", lastGiven };
  return { kind: "none" };
}

export function groupByPerson<E extends PersonEntry>(entries: E[]): Person<E>[] {
  const groups = new Map<string, E[]>();
  for (const entry of entries) {
    const key = personKey(entry.personName);
    if (!key) continue;
    const list = groups.get(key);
    if (list) list.push(entry);
    else groups.set(key, [entry]);
  }

  const people: Person<E>[] = [];
  for (const [key, list] of groups) {
    list.sort(newestFirst);
    const places = [...new Set(list.map((e) => e.place?.trim()).filter((p): p is string => !!p))];
    let received = 0;
    let given = 0;
    for (const e of list) {
      if (e.direction === "given") given += e.amount;
      else received += e.amount;
    }
    people.push({
      key,
      name: list[0].personName.trim(),
      places,
      entries: list,
      received,
      given,
      lastActivity: whenOf(list[0]),
      turn: turnFor(list),
    });
  }

  // People you owe a return to come first, then most recent activity.
  return people.sort(
    (a, b) =>
      Number(b.turn.kind === "yours") - Number(a.turn.kind === "yours") ||
      b.lastActivity.localeCompare(a.lastActivity) ||
      a.name.localeCompare(b.name),
  );
}
