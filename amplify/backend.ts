import { defineBackend } from "@aws-amplify/backend";
import { Stack } from "aws-cdk-lib";
import { Rule, Schedule } from "aws-cdk-lib/aws-events";
import { LambdaFunction } from "aws-cdk-lib/aws-events-targets";
import { PolicyStatement } from "aws-cdk-lib/aws-iam";
import { Topic } from "aws-cdk-lib/aws-sns";
import { auth } from "./auth/resource";
import { data } from "./data/resource";
import { storage } from "./storage/resource";
import { familyFunction } from "./functions/family/resource";
import { scanFunction } from "./functions/scan/resource";
import { reminderFunction } from "./functions/reminders/resource";

const backend = defineBackend({
  auth,
  data,
  storage,
  familyFunction,
  scanFunction,
  reminderFunction,
});

const userPool = backend.auth.resources.userPool;

// The family function creates one Cognito group per family and adds members to it.
backend.familyFunction.addEnvironment("USER_POOL_ID", userPool.userPoolId);
backend.familyFunction.resources.lambda.addToRolePolicy(
  new PolicyStatement({
    actions: ["cognito-idp:CreateGroup", "cognito-idp:AdminAddUserToGroup"],
    resources: [userPool.userPoolArn],
  }),
);

// The scan function reads handwriting with Amazon Textract.
// Textract's DetectDocumentText has no resource-level permissions, so "*" is required.
backend.scanFunction.resources.lambda.addToRolePolicy(
  new PolicyStatement({
    actions: ["textract:DetectDocumentText"],
    resources: ["*"],
  }),
);

// ---------- Reminders: SNS email + a daily EventBridge rule ----------
const reminderLambda = backend.reminderFunction.resources.lambda;
const reminderStack = Stack.of(reminderLambda);

// One topic for all families; each email subscription carries a filter policy
// on the "familyGroup" message attribute, so people only get their own family's reminders.
const reminderTopic = new Topic(reminderStack, "ShagunReminderTopic", {
  displayName: "Shagun Ledger",
});
reminderTopic.grantPublish(reminderLambda);

backend.reminderFunction.addEnvironment("REMINDER_TOPIC_ARN", reminderTopic.topicArn);
backend.reminderFunction.addEnvironment("USER_POOL_ID", userPool.userPoolId);
reminderLambda.addToRolePolicy(
  new PolicyStatement({
    actions: ["sns:Subscribe", "sns:ListSubscriptionsByTopic"],
    resources: [reminderTopic.topicArn],
  }),
);
reminderLambda.addToRolePolicy(
  // Subscription ARNs are "<topic arn>:<id>".
  new PolicyStatement({
    actions: ["sns:GetSubscriptionAttributes"],
    resources: [`${reminderTopic.topicArn}:*`],
  }),
);
reminderLambda.addToRolePolicy(
  new PolicyStatement({
    actions: ["cognito-idp:AdminGetUser"],
    resources: [userPool.userPoolArn],
  }),
);

// Every day at 9:00 AM India time (03:30 UTC).
new Rule(reminderStack, "DailyShagunReminders", {
  description: "Emails families about events in the next 3 days",
  schedule: Schedule.cron({ minute: "30", hour: "3" }),
  targets: [new LambdaFunction(reminderLambda)],
});
