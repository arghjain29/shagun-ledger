import { defineAuth } from "@aws-amplify/backend";

/**
 * Email + password sign-in (Amazon Cognito).
 * Each family is a Cognito group; the family function adds people to it.
 */
export const auth = defineAuth({
  loginWith: {
    email: true,
  },
  userAttributes: {
    preferredUsername: {
      mutable: true,
      required: false,
    },
  },
});
