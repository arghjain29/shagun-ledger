![Shagun Ledger: your family's shagun notebook, shared, searchable and never forgotten.](docs/banner.png)

Photograph your family's handwritten shagun notebook. AWS reads the page, the whole family shares one searchable register, and before the next wedding you get an email saying what that family gave you last time, and what to give back.

**Live:** https://shagun-ledger.amplify.app/

Built for WinterHacks 2026 (WeMakeDevs × AWS Builder Center): the wedding and festival season is when every Indian family opens its shagun notebook.

## The problem

At every wedding, mundan and Diwali, families give and receive **shagun**: cash gifts, usually an amount ending in 1 (₹501, ₹1,101). The custom is to return at least as much when it's the other family's turn.

The record of who gave what lives in a handwritten notebook that one person keeps. It can't be searched, it gets lost, and when the next invitation arrives, nobody at the other end of the family knows what Sharma ji gave at your sister's wedding.

## What it does

- **Scan a page.** Take a photo of a notebook page. Amazon Textract reads it, and the app rebuilds each line into a name, place and amount. You review every row (unclear ones are flagged) before anything is saved.
- **One register for the family.** Create a family, share a 10-character invite code, and everyone sees and adds to the same register. Search by name or place, or switch to the People view to see, for each family, whose turn it is to give.
- **Know what to give.** Open a person and the app shows what they last gave you and suggests a return in the shagun style, ending in 1: ₹1,100 becomes ₹1,101, ₹2,150 becomes ₹2,201, and ₹501 stays ₹501.
- **Reminders before the event.** Add an upcoming wedding or event. Every morning at 9 AM IST, the app emails family members about any event in the next 3 days, with what that person gave and the suggested amount. You can also send a reminder immediately.

## How it's built on AWS

```mermaid
flowchart LR
    U["Phone or laptop<br/>(React app)"]

    subgraph Amplify["AWS Amplify"]
        H["Amplify Hosting"]
    end

    subgraph Backend["Backend (Amplify Gen 2, ap-south-1)"]
        C["Amazon Cognito<br/>sign-in + one group per family"]
        A["AWS AppSync<br/>GraphQL API"]
        D[("Amazon DynamoDB<br/>Family, Entry, UpcomingEvent")]
        LF["Lambda: family<br/>create / join"]
        LS["Lambda: scan"]
        S3[("Amazon S3<br/>notebook photos")]
        T["Amazon Textract<br/>DetectDocumentText"]
        LR["Lambda: reminders"]
        EB["Amazon EventBridge<br/>daily 9 AM IST"]
        SNS["Amazon SNS<br/>email reminders"]
    end

    U -- loads site --> H
    U -- signs in --> C
    U -- queries + mutations --> A
    A --> D
    A --> LF
    LF --> C
    LF --> D
    A --> LS
    LS -- saves photo --> S3
    LS -- reads text --> T
    A --> LR
    EB -- triggers --> LR
    LR --> D
    LR -- publishes --> SNS
    SNS -- email --> U
```

| Service | What it does here |
| --- | --- |
| **Amazon Cognito** | Email sign-in. Each family is a Cognito group, so only its members can read or write its records. |
| **AWS AppSync** | The GraphQL API between the app and everything else. Authorization rules check the caller's family group on every record. |
| **Amazon DynamoDB** | Stores families, register entries and upcoming events. |
| **AWS Lambda** | Three functions: creating and joining families, scanning pages, and reminders (the daily run, email sign-up and send now). |
| **Amazon S3** | Keeps the original notebook photo for each scan. |
| **Amazon Textract** | Reads the handwritten page. The scan Lambda rebuilds rows from word positions and pulls out each amount. |
| **Amazon SNS** | One topic for reminder emails. Each subscription has a filter policy, so a family only receives its own reminders. |
| **Amazon EventBridge** | A scheduled rule runs the reminder Lambda every day at 03:30 UTC (9 AM IST). |
| **AWS Amplify Hosting** | Builds and serves the site from this repository. |

Everything is defined as code with Amplify Gen 2 in [`amplify/`](amplify/). There is no hand-made infrastructure.

### How a scan works

1. The app resizes the photo in the browser (2000px max edge, about 900 KB JPEG) and sends it to the `scanPage` mutation.
2. The scan Lambda checks the caller belongs to the family and that the file really is a JPEG or PNG under 5 MB.
3. In parallel, it saves the photo to S3 and sends it to Textract.
4. [`amplify/functions/scan/parse.ts`](amplify/functions/scan/parse.ts) groups Textract's words into lines by position, takes the right-most amount on each line (handling `2100/-`, `Rs 1,100` and `₹`), and drops serial numbers, dates and headings. It splits name and place on commas or brackets.
5. The rows come back for review. Nothing is saved until you confirm.

## Project layout

```
amplify/
  auth/          Cognito email sign-in
  data/          Data models, custom queries and mutations, authorization
  storage/       S3 bucket and its access rules
  functions/
    family/      Create a family (Cognito group + invite code), join by code
    scan/        S3 + Textract, and the page parser
    reminders/   Daily run, subscribe, status, send now
  backend.ts     IAM permissions, SNS topic, EventBridge rule
src/
  components/    Ledger, scan flow, people, events, reminders
  lib/           API client, formatting, image resizing, shagun suggestions
scripts/         Write amplify_outputs.json during the hosted build
design/          Source artwork for the app icon
```

## Run it locally

You need Node.js 22.12 or later and an AWS account with credentials set up for the AWS CLI. Textract must be available in your account; the app uses `ap-south-1`.

```bash
npm install
npx ampx sandbox        # deploys a personal backend and writes amplify_outputs.json
npm run dev             # in a second terminal
```

Open http://localhost:5173, create an account, and start a family. Stop the sandbox with Ctrl+C; remove it completely with `npx ampx sandbox delete`.

## Deploying

The live site uses a separate backend from the local sandbox.

1. Deploy the production backend:
   ```bash
   npx ampx sandbox --identifier prod --once --outputs-out-dir prod-outputs
   ```
2. Encode its outputs for the hosting build:
   ```bash
   npm run outputs:encode --silent
   ```
   This prints a gzipped base64 string (it must stay under Amplify's 4 KB environment-variable limit).
3. In the Amplify console, set the app's build settings:
   - Environment variable `AMPLIFY_OUTPUTS_B64`: the string from step 2
   - Install command: `npm install --no-audit --no-fund`
   - Build command: `npm run build:hosted`
   - Output directory: `dist`
4. Push to `main`. During the build, [`scripts/write-outputs.mjs`](scripts/write-outputs.mjs) turns the variable back into `amplify_outputs.json`.

Repeat steps 1 and 2 whenever the backend changes.

## Built with

- React 19, Vite and TypeScript
- AWS Amplify Gen 2 and the Amplify UI Authenticator
- Fonts: [Kalam](https://fonts.google.com/specimen/Kalam) for handwriting and [Hind](https://fonts.google.com/specimen/Hind) for the interface, both under the SIL Open Font License, served by Google Fonts
