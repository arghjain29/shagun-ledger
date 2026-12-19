import { generateClient } from "aws-amplify/data";
import { fetchAuthSession } from "aws-amplify/auth";
import type { Schema } from "../../amplify/data/resource";

export const client = generateClient<Schema>();

export type Family = Schema["Family"]["type"];
export type Entry = Schema["Entry"]["type"];
export type Direction = NonNullable<Entry["direction"]>;
export type UpcomingEvent = Schema["UpcomingEvent"]["type"];

/** Family groups this person belongs to, read from their Cognito ID token. */
export async function getFamilyGroups(forceRefresh = false): Promise<string[]> {
  const session = await fetchAuthSession({ forceRefresh });
  const groups = session.tokens?.idToken?.payload["cognito:groups"];
  if (!Array.isArray(groups)) return [];
  return groups.map(String).filter((g) => g.startsWith("fam_"));
}

/** Turns GraphQL errors into one readable message. */
export function firstError(errors?: readonly { message: string }[] | null): string | null {
  if (!errors?.length) return null;
  return errors[0].message;
}

export async function loadEvents(familyGroup: string): Promise<UpcomingEvent[]> {
  const all: UpcomingEvent[] = [];
  let nextToken: string | null | undefined;
  do {
    const { data, errors, nextToken: next } = await client.models.UpcomingEvent.listUpcomingEventByFamilyGroup(
      { familyGroup },
      { limit: 200, nextToken },
    );
    const err = firstError(errors);
    if (err) throw new Error(err);
    all.push(...data);
    nextToken = next;
  } while (nextToken);
  return all;
}

export async function loadAllEntries(familyGroup: string): Promise<Entry[]> {
  const all: Entry[] = [];
  let nextToken: string | null | undefined;
  do {
    const { data, errors, nextToken: next } = await client.models.Entry.listEntryByFamilyGroup(
      { familyGroup },
      { limit: 500, nextToken },
    );
    const err = firstError(errors);
    if (err) throw new Error(err);
    all.push(...data);
    nextToken = next;
  } while (nextToken);
  return all;
}
