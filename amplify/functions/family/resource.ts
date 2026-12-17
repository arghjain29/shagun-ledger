import { defineFunction } from "@aws-amplify/backend";

/**
 * Creates a family or joins one by invite code.
 * Lives in the "data" stack so it can be granted data access and Cognito
 * permissions without a circular dependency between stacks.
 */
export const familyFunction = defineFunction({
  name: "family-handler",
  entry: "./handler.ts",
  timeoutSeconds: 15,
  resourceGroupName: "data",
});
