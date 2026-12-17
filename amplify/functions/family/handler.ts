import { randomBytes, randomUUID } from "node:crypto";
import {
  AdminAddUserToGroupCommand,
  CognitoIdentityProviderClient,
  CreateGroupCommand,
} from "@aws-sdk/client-cognito-identity-provider";
import { Amplify } from "aws-amplify";
import { generateClient } from "aws-amplify/data";
import { getAmplifyDataClientConfig } from "@aws-amplify/backend/function/runtime";
import { env } from "$amplify/env/family-handler";
import type { Schema } from "../../data/resource";

const { resourceConfig, libraryOptions } = await getAmplifyDataClientConfig(env);
Amplify.configure(resourceConfig, libraryOptions);

const data = generateClient<Schema>();
const cognito = new CognitoIdentityProviderClient();
const userPoolId = process.env.USER_POOL_ID!;

type FamilyResult = Schema["FamilyResult"]["type"];

type Operation = "startFamily" | "joinFamily";

// Amplify's function handlers receive `fieldName` at the top level;
// a plain AppSync direct resolver puts it under `info`. Accept both.
interface ResolverEvent {
  arguments: { name?: string; inviteCode?: string };
  identity: { sub: string; username: string } | null;
  fieldName?: Operation;
  info?: { fieldName?: Operation };
}

// No 0/O or 1/I, so codes are easy to read out over the phone.
// 32 symbols divide 256 evenly, so `b % 32` has no bias.
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
// 10 symbols = 50 bits (~10^15 codes): a code grants access to a family's records,
// so it must not be guessable by repeatedly calling joinFamily.
const CODE_LENGTH = 10;

function makeInviteCode(): string {
  const bytes = randomBytes(CODE_LENGTH);
  return Array.from(bytes, (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join("");
}

/** Accepts "k7rm2-qx9tb", "K7RM2 QX9TB" etc. and returns the stored form. */
function normaliseCode(code: string): string {
  return code.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

async function findFamilyByCode(inviteCode: string) {
  const { data: families, errors } = await data.models.Family.listFamilyByInviteCode({
    inviteCode,
  });
  if (errors?.length) throw new Error(errors[0].message);
  return families[0] ?? null;
}

async function addToGroup(username: string, familyGroup: string) {
  await cognito.send(
    new AdminAddUserToGroupCommand({
      UserPoolId: userPoolId,
      Username: username,
      GroupName: familyGroup,
    }),
  );
}

async function startFamily(name: string, username: string, sub: string): Promise<FamilyResult> {
  const trimmed = name.trim();
  if (!trimmed) throw new Error("Give your family a name.");

  let inviteCode = makeInviteCode();
  while (await findFamilyByCode(inviteCode)) inviteCode = makeInviteCode();

  const familyGroup = `fam_${randomUUID().replaceAll("-", "")}`;
  await cognito.send(
    new CreateGroupCommand({
      UserPoolId: userPoolId,
      GroupName: familyGroup,
      Description: trimmed.slice(0, 2048),
    }),
  );
  await addToGroup(username, familyGroup);

  const { data: family, errors } = await data.models.Family.create({
    name: trimmed,
    familyGroup,
    inviteCode,
    createdBy: sub,
  });
  if (errors?.length || !family) throw new Error(errors?.[0]?.message ?? "Could not save the family.");

  return { familyId: family.id, familyGroup, name: family.name, inviteCode };
}

async function joinFamily(code: string, username: string): Promise<FamilyResult> {
  const inviteCode = normaliseCode(code);
  if (inviteCode.length !== CODE_LENGTH) {
    throw new Error(`Invite codes are ${CODE_LENGTH} letters and numbers. Check it with whoever shared it.`);
  }
  const family = await findFamilyByCode(inviteCode);
  if (!family) throw new Error("No family uses that invite code. Check it with whoever shared it.");

  await addToGroup(username, family.familyGroup);
  return {
    familyId: family.id,
    familyGroup: family.familyGroup,
    name: family.name,
    inviteCode: family.inviteCode,
  };
}

export const handler = async (event: ResolverEvent): Promise<FamilyResult> => {
  if (!event.identity?.username) throw new Error("Sign in first.");
  const { username, sub } = event.identity;

  const operation = event.fieldName ?? event.info?.fieldName;
  switch (operation) {
    case "startFamily":
      return startFamily(event.arguments.name ?? "", username, sub);
    case "joinFamily":
      return joinFamily(event.arguments.inviteCode ?? "", username);
    default:
      throw new Error(`Unknown operation: ${String(operation)}`);
  }
};
