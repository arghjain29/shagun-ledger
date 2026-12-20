import { AdminGetUserCommand, CognitoIdentityProviderClient } from "@aws-sdk/client-cognito-identity-provider";
import {
  GetSubscriptionAttributesCommand,
  ListSubscriptionsByTopicCommand,
  PublishCommand,
  SNSClient,
  SubscribeCommand,
} from "@aws-sdk/client-sns";
import { Amplify } from "aws-amplify";
import { generateClient } from "aws-amplify/data";
import { getAmplifyDataClientConfig } from "@aws-amplify/backend/function/runtime";
import { env } from "$amplify/env/reminder-handler";
import type { Schema } from "../../data/resource";
import { buildReminder, daysBetween, todayInIndia, type EventLike } from "./message";

const { resourceConfig, libraryOptions } = await getAmplifyDataClientConfig(env);
Amplify.configure(resourceConfig, libraryOptions);

const data = generateClient<Schema>();
const sns = new SNSClient();
const cognito = new CognitoIdentityProviderClient();
const topicArn = process.env.REMINDER_TOPIC_ARN!;
const userPoolId = process.env.USER_POOL_ID!;

/** The daily run reminds about events this many days ahead (or fewer). */
const REMIND_WITHIN_DAYS = 3;

type ReminderResult = Schema["ReminderResult"]["type"];
type SubscriptionStatus = Schema["SubscriptionStatus"]["type"];
type UpcomingEvent = Schema["UpcomingEvent"]["type"];

interface Identity {
  sub: string;
  username: string;
  groups?: string[] | null;
  claims?: Record<string, unknown>;
}

interface ResolverEvent {
  fieldName?: string;
  info?: { fieldName?: string };
  arguments: { familyGroup?: string; eventId?: string };
  identity: Identity | null;
}

interface ScheduledEvent {
  source: "aws.events";
  "detail-type": string;
}

// ---------- helpers ----------

function callerGroups(identity: Identity): string[] {
  if (Array.isArray(identity.groups)) return identity.groups;
  const fromClaims = identity.claims?.["cognito:groups"];
  return Array.isArray(fromClaims) ? fromClaims.map(String) : [];
}

function requireMember(identity: Identity | null, familyGroup: string): Identity {
  if (!identity?.username) throw new Error("Sign in first.");
  if (!familyGroup.startsWith("fam_") || !callerGroups(identity).includes(familyGroup)) {
    throw new Error("You can only manage reminders for your own family.");
  }
  return identity;
}

/** The app signs in with an access token, which carries no email, so read it from Cognito. */
async function emailOf(username: string): Promise<string> {
  const user = await cognito.send(new AdminGetUserCommand({ UserPoolId: userPoolId, Username: username }));
  const email = user.UserAttributes?.find((a) => a.Name === "email")?.Value;
  if (!email) throw new Error("Your account has no email address.");
  return email.toLowerCase();
}

function check<T>(result: { data: T; errors?: readonly { message: string }[] | null }): T {
  if (result.errors?.length) throw new Error(result.errors[0].message);
  return result.data;
}

async function familyName(familyGroup: string): Promise<string> {
  const families = check(await data.models.Family.listFamilyByFamilyGroup({ familyGroup }));
  return families[0]?.name ?? "your family";
}

async function familyEntries(familyGroup: string) {
  const all = [];
  let nextToken: string | null | undefined;
  do {
    const page = await data.models.Entry.listEntryByFamilyGroup({ familyGroup }, { limit: 500, nextToken });
    all.push(...check(page));
    nextToken = page.nextToken;
  } while (nextToken);
  return all;
}

/**
 * Email subscriptions relevant to a family.
 * Confirmed ones are matched by their filter policy. Pending ones ("PendingConfirmation")
 * don't expose a filter policy, so they're returned by email only; callers match them
 * against the signed-in person's own address.
 */
async function familySubscriptions(familyGroup: string) {
  const confirmed: string[] = [];
  const pending: string[] = [];
  let nextToken: string | undefined;
  do {
    const page = await sns.send(new ListSubscriptionsByTopicCommand({ TopicArn: topicArn, NextToken: nextToken }));
    for (const s of page.Subscriptions ?? []) {
      if (s.Protocol !== "email" || !s.Endpoint || !s.SubscriptionArn) continue;
      const email = s.Endpoint.toLowerCase();
      if (!s.SubscriptionArn.startsWith("arn:")) {
        // Not yet confirmed. Unsubscribed ones linger as "Deleted" for a while: those don't count.
        if (s.SubscriptionArn === "PendingConfirmation") pending.push(email);
        continue;
      }
      const attrs = await sns.send(new GetSubscriptionAttributesCommand({ SubscriptionArn: s.SubscriptionArn }));
      const policy = attrs.Attributes?.FilterPolicy ?? "";
      if (policy.includes(`"${familyGroup}"`)) confirmed.push(email);
    }
    nextToken = page.NextToken;
  } while (nextToken);
  return { confirmed, pending };
}

function statusFor(email: string, subs: { confirmed: string[]; pending: string[] }): "confirmed" | "pending" | "none" {
  if (subs.confirmed.includes(email)) return "confirmed";
  if (subs.pending.includes(email)) return "pending";
  return "none";
}

async function sendFor(event: UpcomingEvent, today: string): Promise<ReminderResult> {
  const [entries, name, subs] = await Promise.all([
    familyEntries(event.familyGroup),
    familyName(event.familyGroup),
    familySubscriptions(event.familyGroup),
  ]);
  const eventLike: EventLike = { title: event.title, date: event.date, personName: event.personName };
  const { subject, message } = buildReminder(eventLike, entries, name, today);
  const confirmed = subs.confirmed.length;

  if (confirmed > 0) {
    await sns.send(
      new PublishCommand({
        TopicArn: topicArn,
        Subject: subject,
        Message: message,
        MessageAttributes: { familyGroup: { DataType: "String", StringValue: event.familyGroup } },
      }),
    );
  }
  await data.models.UpcomingEvent.update({ id: event.id, remindedAt: new Date().toISOString() });
  return { sentTo: confirmed, subject, message };
}

// ---------- operations ----------

async function subscribe(identity: Identity | null, familyGroup: string): Promise<SubscriptionStatus> {
  const caller = requireMember(identity, familyGroup);
  const email = await emailOf(caller.username);

  const current = statusFor(email, await familySubscriptions(familyGroup));
  if (current !== "none") return { email, status: current };

  await sns.send(
    new SubscribeCommand({
      TopicArn: topicArn,
      Protocol: "email",
      Endpoint: email,
      Attributes: { FilterPolicy: JSON.stringify({ familyGroup: [familyGroup] }) },
    }),
  );
  return { email, status: "pending" };
}

async function status(identity: Identity | null, familyGroup: string): Promise<SubscriptionStatus> {
  const caller = requireMember(identity, familyGroup);
  const email = await emailOf(caller.username);
  return { email, status: statusFor(email, await familySubscriptions(familyGroup)) };
}

async function sendNow(identity: Identity | null, eventId: string): Promise<ReminderResult> {
  const event = check(await data.models.UpcomingEvent.get({ id: eventId }));
  if (!event) throw new Error("That event no longer exists.");
  requireMember(identity, event.familyGroup);
  return sendFor(event, todayInIndia());
}

/** Daily: one reminder per event, once it is within REMIND_WITHIN_DAYS. */
async function dailyRun(): Promise<{ checked: number; reminded: number }> {
  const today = todayInIndia();
  let checked = 0;
  let reminded = 0;
  let nextToken: string | null | undefined;
  do {
    const page = await data.models.UpcomingEvent.list({ limit: 500, nextToken });
    for (const event of check(page)) {
      checked++;
      const days = daysBetween(today, event.date);
      if (days < 0 || days > REMIND_WITHIN_DAYS || event.remindedAt) continue;
      try {
        await sendFor(event, today);
        reminded++;
      } catch (e) {
        console.error(JSON.stringify({ eventId: event.id, error: e instanceof Error ? e.message : String(e) }));
      }
    }
    nextToken = page.nextToken;
  } while (nextToken);
  console.log(JSON.stringify({ today, checked, reminded }));
  return { checked, reminded };
}

export const handler = async (event: ResolverEvent | ScheduledEvent) => {
  if ("source" in event && event.source === "aws.events") return dailyRun();

  const call = event as ResolverEvent;
  const operation = call.fieldName ?? call.info?.fieldName;
  switch (operation) {
    case "subscribeReminders":
      return subscribe(call.identity, call.arguments.familyGroup ?? "");
    case "reminderStatus":
      return status(call.identity, call.arguments.familyGroup ?? "");
    case "sendReminderNow":
      return sendNow(call.identity, call.arguments.eventId ?? "");
    default:
      throw new Error(`Unknown operation: ${String(operation)}`);
  }
};
