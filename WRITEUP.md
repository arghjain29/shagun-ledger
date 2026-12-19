# Shagun Ledger: WinterHacks 2026 writeup

**Live app:** https://shagun-ledger.amplify.app/
**Code:** https://github.com/arghjain29/shagun-ledger

## The problem

Winter is wedding season in India, and every wedding, mundan and Diwali comes with shagun: cash gifts in amounts ending in 1, like ₹501 or ₹1,101. The unwritten rule is to return at least as much when it's the other family's turn.

Families track this in a handwritten notebook that one person keeps. It can't be searched, it gets lost, and when an invitation arrives, the cousin who is actually going to the wedding has no idea what that family gave last time.

## What I built

Shagun Ledger turns that notebook into a register the whole family shares.

1. **Scan a page.** Photograph a notebook page. Amazon Textract reads it and the app turns each line into a name, place and amount. You check the rows, with unclear ones flagged, before saving.
2. **Share it.** One family, one register. Members join with an invite code, and everyone can search, add and edit entries.
3. **Know what to give.** For each person, the app shows what they last gave you and suggests a return the traditional way (₹1,100 → ₹1,101).
4. **Get reminded.** Add an upcoming event. Every morning at 9 AM IST, family members who signed up get an email for any event within 3 days, saying what that person gave and what to give back.

The design follows the thing it replaces: a ruled school register with a red margin line, names and amounts in handwriting, blue ink for money received and red for money given.

## How it uses AWS

Everything is defined as code with AWS Amplify Gen 2 and deployed to `ap-south-1`.

- **Amazon Cognito:** email sign-in. Each family is a Cognito group, and every record is locked to its group.
- **AWS AppSync + Amazon DynamoDB:** the GraphQL API and the tables for families, entries and events.
- **AWS Lambda:** three functions, for creating and joining families, scanning pages, and reminders.
- **Amazon S3:** stores the original photo of every scanned page.
- **Amazon Textract:** reads the page. My parser rebuilds rows from word positions and pulls out amounts written as `2100/-`, `Rs 1,100` or `₹501`.
- **Amazon SNS:** sends reminder emails, with a filter policy on each subscription so families only get their own.
- **Amazon EventBridge:** a daily schedule that runs the reminder Lambda.
- **AWS Amplify Hosting:** builds and serves the site from GitHub.

## Challenges

- **Bedrock wasn't available.** I planned to have a model on Amazon Bedrock tidy up Textract's output. My new account's Bedrock quota was zero, so instead I wrote a parser that works from Textract's word positions. It reads my test notebook page correctly, and the review step lets you fix anything it gets wrong before saving.
- **Keeping families apart.** Family data is protected by AppSync authorization rules on the Cognito group. The Lambdas check membership themselves, and invite codes are 10 characters so they can't be guessed.
- **Hosting a separate production backend.** The hosting build needs the production backend's config file, but it's too big for an environment variable. I gzip and base64 it, and a small script restores it during the build.

## AI tools used

- **Claude Code:** used for deep planning, code review, debugging, working through complex AWS CLI commands and deployment issues, and preparing technical documentation.
- **GitHub Copilot:** used for inline code suggestions and auto-completions during development.
- **Amazon Textract:** the AI service inside the product that reads handwritten pages.

## What's next

- Show the original photo next to each scanned entry.
- Hindi and Hinglish pages.
- WhatsApp reminders, since that's where families actually talk.
