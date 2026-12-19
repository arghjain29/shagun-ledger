# Shagun Ledger

## Problem

In Indian families, every wedding and festival comes with **shagun**, cash gifts that people are expected to return in equal or greater amounts at the giver's own family events.

Families track these in **handwritten notebooks** that:

- get lost
- can't be searched
- live with only one person

So before the next wedding, nobody knows how much Sharma ji gave last time.

## Solution

**Shagun Ledger** turns that notebook into a shared digital ledger for the whole family.

- **Snap a page:** take a photo of a notebook page.
- **AWS reads it:** Amazon Textract reads the page and turns each line into an entry (name, place, amount) that you check before saving.
- **Shared ledger:** every family member sees the same records.
- **Reminders:** before an upcoming event, the app reminds you what that person gave you, so you return the right shagun.
