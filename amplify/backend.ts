import { defineBackend } from "@aws-amplify/backend";
import { PolicyStatement } from "aws-cdk-lib/aws-iam";
import { auth } from "./auth/resource";
import { data } from "./data/resource";
import { storage } from "./storage/resource";
import { familyFunction } from "./functions/family/resource";

const backend = defineBackend({
  auth,
  data,
  storage,
  familyFunction,
});

// The family function creates one Cognito group per family and adds members to it.
const userPool = backend.auth.resources.userPool;
const familyLambda = backend.familyFunction.resources.lambda;

backend.familyFunction.addEnvironment("USER_POOL_ID", userPool.userPoolId);
familyLambda.addToRolePolicy(
  new PolicyStatement({
    actions: ["cognito-idp:CreateGroup", "cognito-idp:AdminAddUserToGroup"],
    resources: [userPool.userPoolArn],
  }),
);
