/**
 * Builds the reminder text for one upcoming event. Pure, so it can be tested
 * without AWS, and reuses the app's own "whose turn" logic.
 */
import { groupByPerson, personKey, type PersonEntry } from "../../../src/lib/people";

export interface EventLike {
  title: string;
  date: string; // YYYY-MM-DD
  personName?: string | null;
}

export interface ReminderText {
  /** SNS email subjects must be plain ASCII and under 100 characters. */
  subject: string;
  message: string;
}

const rupees = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });
const longDate = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

function formatDate(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  return Number.isNaN(d.getTime()) ? iso : longDate.format(d);
}

/** Today's date in India, as YYYY-MM-DD. */
export function todayInIndia(now = new Date()): string {
  return new Date(now.getTime() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

export function daysBetween(fromIso: string, toIso: string): number {
  return Math.round((Date.parse(`${toIso}T00:00:00Z`) - Date.parse(`${fromIso}T00:00:00Z`)) / 86_400_000);
}

function whenText(days: number): string {
  if (days === 0) return "today";
  if (days === 1) return "tomorrow";
  if (days > 1) return `in ${days} days`;
  return `${-days} days ago`;
}

function ascii(text: string, max: number): string {
  const clean = text.replace(/[^\x20-\x7E]/g, "").replace(/\s+/g, " ").trim();
  return clean.length > max ? `${clean.slice(0, max - 1).trim()}.` : clean;
}

export function buildReminder(
  event: EventLike,
  entries: PersonEntry[],
  familyName: string,
  today: string,
): ReminderText {
  const days = daysBetween(today, event.date);
  const when = whenText(days);
  const lines = [`${event.title} is on ${formatDate(event.date)} (${when}).`, ""];

  const name = event.personName?.trim();
  if (name) {
    const person = groupByPerson(entries).find((p) => p.key === personKey(name));
    const turn = person?.turn;
    if (turn?.kind === "yours") {
      const last = turn.lastReceived;
      const at = [last.eventName, last.eventDate ? formatDate(last.eventDate) : null].filter(Boolean).join(", ");
      lines.push(`${person!.name} gave you ${rupees.format(last.amount)}${at ? ` at ${at}` : ""}.`);
      lines.push(`Suggested shagun: ${rupees.format(turn.suggested)}.`);
    } else if (turn?.kind === "theirs") {
      lines.push(`You last gave ${person!.name} ${rupees.format(turn.lastGiven.amount)}. Nothing is due from you.`);
    } else {
      lines.push(`There's no past shagun with ${name} in your register yet.`);
    }
  }

  lines.push("", `Shagun Ledger, ${familyName}`);
  return {
    subject: ascii(`Shagun reminder: ${event.title} ${when}`, 99),
    message: lines.join("\n"),
  };
}
