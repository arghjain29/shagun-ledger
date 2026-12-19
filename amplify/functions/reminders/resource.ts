import { defineFunction } from "@aws-amplify/backend";

/**
 * Upcoming-event reminders over Amazon SNS email.
 * - Daily (EventBridge rule, set up in backend.ts): reminds families about events in the next 3 days.
 * - subscribeReminders / reminderStatus: subscribes the caller's email to their family's reminders.
 * - sendReminderNow: sends one event's reminder immediately (also used for the demo).
 * Lives in the "data" stack because it reads and updates models.
 */
export const reminderFunction = defineFunction({
  name: "reminder-handler",
  entry: "./handler.ts",
  timeoutSeconds: 60,
  resourceGroupName: "data",
});
