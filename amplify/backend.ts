import { defineBackend } from "@aws-amplify/backend";
import { PolicyStatement } from "aws-cdk-lib/aws-iam";
import { auth } from "./auth/resource";
import { data } from "./data/resource";
import { storage } from "./storage/resource";
import { familyFunction } from "./functions/family/resource";
import { scanFunction } from "./functions/scan/resource";

const backend = defineBackend({
  auth,
  data,
  storage,
  familyFunction,
  scanFunction,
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

// The scan function reads handwriting with Amazon Textract.
// Textract's DetectDocumentText has no resource-level permissions, so "*" is required.
backend.scanFunction.resources.lambda.addToRolePolicy(
  new PolicyStatement({
    actions: ["textract:DetectDocumentText"],
    resources: ["*"],
  }),
);
