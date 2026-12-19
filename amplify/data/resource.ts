import { type ClientSchema, a, defineData } from "@aws-amplify/backend";
import { familyFunction } from "../functions/family/resource";
import { scanFunction } from "../functions/scan/resource";
import { reminderFunction } from "../functions/reminders/resource";

/**
 * Sharing model: every family is a Cognito group (named in `familyGroup`).
 * Records carry that group name, and only members of the group can read
 * or change them.
 */
const schema = a
  .schema({
    Direction: a.enum(["received", "given"]),

    Family: a
      .model({
        name: a.string().required(),
        familyGroup: a.string().required(),
        inviteCode: a.string().required(),
        createdBy: a.string(),
      })
      .secondaryIndexes((index) => [index("inviteCode"), index("familyGroup")])
      .authorization((allow) => [allow.groupDefinedIn("familyGroup")]),

    Entry: a
      .model({
        familyGroup: a.string().required(),
        personName: a.string().required(),
        place: a.string(),
        amount: a.integer().required(),
        direction: a.ref("Direction").required(),
        eventName: a.string(),
        eventDate: a.date(),
        note: a.string(),
        photoKey: a.string(),
        confidence: a.float(),
        addedBy: a.string(),
      })
      .secondaryIndexes((index) => [index("familyGroup")])
      .authorization((allow) => [allow.groupDefinedIn("familyGroup")]),

    UpcomingEvent: a
      .model({
        familyGroup: a.string().required(),
        title: a.string().required(),
        personName: a.string(),
        date: a.date().required(),
        /** Set when the reminder email goes out, so the daily run sends it only once. */
        remindedAt: a.datetime(),
      })
      .secondaryIndexes((index) => [index("familyGroup")])
      .authorization((allow) => [allow.groupDefinedIn("familyGroup")]),

    FamilyResult: a.customType({
      familyId: a.string().required(),
      familyGroup: a.string().required(),
      name: a.string().required(),
      inviteCode: a.string().required(),
    }),

    startFamily: a
      .mutation()
      .arguments({ name: a.string().required() })
      .returns(a.ref("FamilyResult"))
      .authorization((allow) => [allow.authenticated()])
      .handler(a.handler.function(familyFunction)),

    joinFamily: a
      .mutation()
      .arguments({ inviteCode: a.string().required() })
      .returns(a.ref("FamilyResult"))
      .authorization((allow) => [allow.authenticated()])
      .handler(a.handler.function(familyFunction)),

    ScanRow: a.customType({
      personName: a.string().required(),
      place: a.string(),
      amount: a.integer().required(),
      confidence: a.float().required(),
      rawText: a.string().required(),
    }),

    ScanResult: a.customType({
      photoKey: a.string().required(),
      rows: a.ref("ScanRow").required().array().required(),
      unmatchedLines: a.string().required().array().required(),
      wordCount: a.integer().required(),
    }),

    // The handler checks the caller belongs to `familyGroup` before reading the photo.
    scanPage: a
      .mutation()
      .arguments({
        familyGroup: a.string().required(),
        imageBase64: a.string().required(),
      })
      .returns(a.ref("ScanResult"))
      .authorization((allow) => [allow.authenticated()])
      .handler(a.handler.function(scanFunction)),

    ReminderResult: a.customType({
      /** Confirmed email subscribers the reminder went to (0 = nobody has confirmed yet). */
      sentTo: a.integer().required(),
      subject: a.string().required(),
      message: a.string().required(),
    }),

    SubscriptionStatus: a.customType({
      email: a.string().required(),
      /** "none", "pending" (confirmation email sent) or "confirmed". */
      status: a.string().required(),
    }),

    // Each handler checks the caller belongs to the family before acting.
    subscribeReminders: a
      .mutation()
      .arguments({ familyGroup: a.string().required() })
      .returns(a.ref("SubscriptionStatus"))
      .authorization((allow) => [allow.authenticated()])
      .handler(a.handler.function(reminderFunction)),

    reminderStatus: a
      .query()
      .arguments({ familyGroup: a.string().required() })
      .returns(a.ref("SubscriptionStatus"))
      .authorization((allow) => [allow.authenticated()])
      .handler(a.handler.function(reminderFunction)),

    sendReminderNow: a
      .mutation()
      .arguments({ eventId: a.id().required() })
      .returns(a.ref("ReminderResult"))
      .authorization((allow) => [allow.authenticated()])
      .handler(a.handler.function(reminderFunction)),
  })
  .authorization((allow) => [allow.resource(familyFunction), allow.resource(reminderFunction)]);

export type Schema = ClientSchema<typeof schema>;

export const data = defineData({
  schema,
  authorizationModes: {
    defaultAuthorizationMode: "userPool",
  },
});
