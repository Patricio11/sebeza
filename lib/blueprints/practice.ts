/**
 * Quick check: two short practice questions per skill on the Career compass
 * (2026-12-06).
 *
 * Why this exists: "learn Cash handling" is abstract. A real question an
 * interviewer or supervisor would ask makes the skill concrete in ten
 * seconds, and tells the seeker honestly whether they already have it
 * ("I already have this") or should put it on their list.
 *
 * What it is NOT: a test, a score or a verification. Nothing is stored, no
 * badge is earned and nothing reaches an employer. The seeker judges their
 * own answer against "a good answer covers". It costs no AI tokens and
 * works offline once the page has loaded.
 *
 * Content is written in plain English for a phone screen. Skills without a
 * hand-written set fall back to two general questions built from the skill
 * name, so every skill has a check.
 */

export interface PracticeQuestion {
  q: string;
  /** What a good answer covers: two to four short points. */
  good: string[];
}

export const PRACTICE: Record<string, PracticeQuestion[]> = {
  "pos-systems": [
    {
      q: "A customer wants to pay half in cash and half by card. Talk through what you do on the till.",
      good: [
        "Ring up everything first, then choose split payment",
        "Take and count the cash part before the card part",
        "Check the card slip says approved before handing over goods",
      ],
    },
    {
      q: "You scanned an item twice by mistake. How do you fix it?",
      good: [
        "Void the line before the sale is closed, not after",
        "Call a supervisor if your till needs an override",
        "Tell the customer what you are doing so the total makes sense",
      ],
    },
  ],
  "cash-handling": [
    {
      q: "At cash-up your till is R50 short. What do you do?",
      good: [
        "Recount the float and the notes before anything else",
        "Check slips, voids and card totals for a keying error",
        "Report it and write it down; never top it up from your own pocket",
      ],
    },
    {
      q: "A customer hands you a R200 note that looks wrong. What now?",
      good: [
        "Check the watermark, the security thread and the feel of the paper",
        "Stay polite and ask for another way to pay",
        "Follow the store rule and call a supervisor; do not accuse the customer",
      ],
    },
  ],
  "customer-service": [
    {
      q: "A customer is angry about something that is not your fault. What are your first three moves?",
      good: [
        "Listen without interrupting and stay calm",
        "Say back what the problem is so they know you heard it",
        "Offer what you can do now, and fetch help for what you cannot",
      ],
    },
    {
      q: "Tell me about a time you went out of your way for a customer.",
      good: [
        "A real situation, not a general statement",
        "What you did, step by step",
        "How it ended for the customer and for the business",
      ],
    },
  ],
  "time-management": [
    {
      q: "You have three tasks due today and time for two. How do you decide?",
      good: [
        "Rank by deadline and by who is blocked if it slips",
        "Tell your supervisor early, not at the end of the day",
        "Finish two properly instead of three badly",
      ],
    },
    {
      q: "How do you make sure you are on time for an early shift?",
      good: [
        "Plan transport the night before, with a backup",
        "Aim to arrive early, not exactly on time",
        "Call ahead the moment you know you will be late",
      ],
    },
  ],
  upselling: [
    {
      q: "A customer is buying a phone. What would you offer with it, and how would you say it?",
      good: [
        "Something that fits the purchase: a cover, a screen protector, airtime",
        "Give the benefit, not just the price",
        "Accept a no the first time; never push",
      ],
    },
    {
      q: "What is the difference between helping a customer and pressuring them?",
      good: [
        "Helping starts with a question about what they need",
        "You suggest once and respect the answer",
        "A customer who trusts you comes back",
      ],
    },
  ],
  communication: [
    {
      q: "Explain your current or last job to someone who has never done it, in under a minute.",
      good: [
        "Plain words, no jargon",
        "What you do, for whom, and why it matters",
        "A clear start and a clear end",
      ],
    },
    {
      q: "You got an instruction you did not fully understand. What do you do?",
      good: [
        "Ask straight away, before starting",
        "Repeat it back in your own words to confirm",
        "Write it down if it has several steps",
      ],
    },
  ],
  "ms-office": [
    {
      q: "Your manager needs a one-page letter sent as a PDF in ten minutes. Walk through it.",
      good: [
        "Type it in Word with a clear heading and date",
        "Run the spell check and read it once yourself",
        "Save as PDF and attach it to an email with a clear subject line",
      ],
    },
    {
      q: "How would you keep a shared document from turning into five different copies?",
      good: [
        "One file in one shared place",
        "A clear file name with a date or version",
        "Agree who edits and when",
      ],
    },
  ],
  "data-capture": [
    {
      q: "You have 200 forms to capture today. How do you keep mistakes out?",
      good: [
        "Work in batches and check each batch before moving on",
        "Take care with numbers: ID numbers, amounts, dates",
        "Flag unreadable forms instead of guessing",
      ],
    },
    {
      q: "Halfway through, you notice you have been typing a field wrong. What now?",
      good: [
        "Stop and work out where the mistake started",
        "Fix every affected record, not just the last one",
        "Tell your supervisor; hidden errors cost more later",
      ],
    },
  ],
  "records-filing": [
    {
      q: "Someone needs a document from two years ago, right now. How does your filing make that possible?",
      good: [
        "One consistent order: by name, date or reference number",
        "Clear labels on every file and box",
        "A register of what has been taken out and by whom",
      ],
    },
    {
      q: "Why does it matter who can see a personnel or customer file?",
      good: [
        "The files hold personal information protected by POPIA",
        "Only people who need it for their work should open it",
        "Locked storage, and no files left on desks",
      ],
    },
  ],
  "telephone-etiquette": [
    {
      q: "Answer the phone for a company called Khanya Supplies. What do you say?",
      good: [
        "A greeting, the company name and your own name",
        "An offer to help",
        "A calm and clear voice, not rushed",
      ],
    },
    {
      q: "The person the caller wants is out. How do you take the message?",
      good: [
        "Name, number, reason for the call and the time",
        "Read the number back to confirm it",
        "Say when they can expect a call back, and pass it on",
      ],
    },
  ],
  merchandising: [
    {
      q: "A new product arrives. Where on the shelf do you put it, and why?",
      good: [
        "Eye level sells best",
        "Next to the products people buy with it",
        "Price label visible and facing forward",
      ],
    },
    {
      q: "What does first in, first out mean, and when does it matter most?",
      good: [
        "Older stock goes to the front, new stock behind",
        "It matters most for anything with an expiry date",
        "It prevents waste and unsafe products on the shelf",
      ],
    },
  ],
  "stock-take": [
    {
      q: "Your count says 40 and the system says 46. What do you do?",
      good: [
        "Recount before changing anything",
        "Check other places: the storeroom, displays, returns",
        "Record the difference and report it; do not adjust it quietly",
      ],
    },
    {
      q: "How do you avoid counting the same shelf twice?",
      good: [
        "Work in one direction, section by section",
        "Mark each section as counted",
        "Stop stock moving during the count",
      ],
    },
  ],
  git: [
    {
      q: "You committed to the wrong branch but have not pushed yet. How do you fix it?",
      good: [
        "Create or switch to the right branch and bring the commit across",
        "Remove it from the wrong branch (reset, or cherry-pick then reset)",
        "Check git status and git log before and after",
      ],
    },
    {
      q: "What makes a good commit message?",
      good: [
        "Says what changed and why, in one short line",
        "One logical change per commit",
        "Someone can understand it six months later",
      ],
    },
  ],
  javascript: [
    {
      q: "What is the difference between let, const and var?",
      good: [
        "let and const are block scoped; var is function scoped",
        "const cannot be reassigned, but an object it holds can still change",
        "Use const by default and let when the value changes",
      ],
    },
    {
      q: "What does await do, and what happens if you forget it?",
      good: [
        "It pauses the function until the promise settles",
        "Without it you hold a promise, not the value",
        "Errors need try and catch (or .catch) to be handled",
      ],
    },
  ],
  sql: [
    {
      q: "How would you find customers who have never placed an order?",
      good: [
        "LEFT JOIN customers to orders and keep rows where the order is NULL",
        "Or use NOT EXISTS with a subquery",
        "Say which you would choose and why",
      ],
    },
    {
      q: "A query is slow on a big table. What do you check first?",
      good: [
        "The query plan (EXPLAIN)",
        "Whether the WHERE and JOIN columns have indexes",
        "Whether it selects more rows or columns than it needs",
      ],
    },
  ],
  "problem-solving": [
    {
      q: "Tell me about a problem at work or school that you solved without being told how.",
      good: [
        "What the problem was and why it mattered",
        "What you tried, including what did not work",
        "The result, and what you would do differently",
      ],
    },
    {
      q: "Something breaks and you do not know why. What are your first steps?",
      good: [
        "Find out what changed most recently",
        "Reproduce the problem before trying fixes",
        "Change one thing at a time, and ask for help early",
      ],
    },
  ],
  "rest-apis": [
    {
      q: "What is the difference between GET, POST, PUT and DELETE?",
      good: [
        "GET reads, POST creates, PUT replaces or updates, DELETE removes",
        "GET must never change data",
        "PUT and DELETE should be safe to repeat",
      ],
    },
    {
      q: "An API call returns 401. Then another returns 500. What does each tell you?",
      good: [
        "401: you are not signed in, or the token is wrong or expired",
        "500: the server failed; the fault is probably not your request",
        "Read the response body and the logs before guessing",
      ],
    },
  ],
  testing: [
    {
      q: "What is the difference between a unit test and an end-to-end test?",
      good: [
        "A unit test checks one small piece on its own, and runs fast",
        "An end-to-end test drives the whole app the way a user would",
        "You need both; most tests should be the fast kind",
      ],
    },
    {
      q: "You fixed a bug. How do you make sure it does not come back?",
      good: [
        "Write a test that fails without the fix",
        "Confirm it passes with the fix",
        "Keep it in the suite that runs on every change",
      ],
    },
  ],
  "html-css": [
    {
      q: "A page looks fine on your laptop but breaks on a phone. Where do you look?",
      good: [
        "Fixed widths that should be flexible",
        "The viewport meta tag and the media queries",
        "Test at a small width in the browser tools, around 360px",
      ],
    },
    {
      q: "Why use a button element instead of a clickable div?",
      good: [
        "It works with the keyboard and with screen readers",
        "It has focus and disabled states built in",
        "The right element means less code to get right",
      ],
    },
  ],
  agile: [
    {
      q: "What is a daily stand-up for, and what do you say in it?",
      good: [
        "It keeps the team in sync; it is not a report to the boss",
        "What you did, what you will do, and what is blocking you",
        "Short: details are taken up afterwards",
      ],
    },
    {
      q: "Mid-sprint, a task turns out to be twice as big as planned. What do you do?",
      good: [
        "Say so as soon as you know",
        "Split it, or agree what drops out of the sprint",
        "Do not quietly work late and hope",
      ],
    },
  ],
  "ticketing-systems": [
    {
      q: "A user says only: my computer is broken. What do you write on the ticket?",
      good: [
        "Who, which device, and what exactly happens",
        "When it started and what changed",
        "What you already tried, and how urgent it is for them",
      ],
    },
    {
      q: "Why update a ticket even when nothing is fixed yet?",
      good: [
        "The user knows somebody is working on it",
        "A colleague can pick it up without starting over",
        "It leaves a record for the next time it happens",
      ],
    },
  ],
  "windows-admin": [
    {
      q: "A user cannot log in. What do you check, in order?",
      good: [
        "Caps lock, the right username and the right domain",
        "Whether the account is locked or the password has expired",
        "Network connection, then reset the password following the rules",
      ],
    },
    {
      q: "Why should people not work day to day on an administrator account?",
      good: [
        "A mistake or a virus gets full control of the machine",
        "Least privilege: only the access the job needs",
        "Admin rights are used for the task, then put away",
      ],
    },
  ],
  "networking-basics": [
    {
      q: "One computer has no internet and the others are fine. How do you narrow it down?",
      good: [
        "Check the cable or the Wi-Fi connection first",
        "Check that it has an IP address, then ping the router",
        "Then test DNS: does an IP address work when a site name does not?",
      ],
    },
    {
      q: "What do an IP address and DNS each do?",
      good: [
        "An IP address is the address of a device on a network",
        "DNS turns a name into an IP address",
        "When DNS fails, sites do not load even though the connection works",
      ],
    },
  ],
  teamwork: [
    {
      q: "Tell me about a time a teammate was not pulling their weight. What did you do?",
      good: [
        "You spoke to them first, in private and with respect",
        "You kept the focus on the work, not the person",
        "You escalated only when that did not work",
      ],
    },
    {
      q: "What do you do when you finish your tasks early on a busy shift?",
      good: [
        "Offer to help where the pressure is",
        "Ask instead of assuming",
        "Do not disappear or wait to be told",
      ],
    },
  ],
  excel: [
    {
      q: "You have a list of sales with dates and amounts. How do you get a total per month?",
      good: [
        "A pivot table with the date grouped by month",
        "Or SUMIFS with a start and an end date",
        "Check the total against the full sum",
      ],
    },
    {
      q: "What does a lookup (VLOOKUP or XLOOKUP) do, and how does it go wrong?",
      good: [
        "It fetches a value from another table using a key",
        "It fails on extra spaces, numbers stored as text and missing keys",
        "Use an exact match unless you really want the nearest one",
      ],
    },
  ],
  sales: [
    {
      q: "A customer says it is too expensive. What do you say next?",
      good: [
        "Ask what they are comparing it with",
        "Go back to what they said they need",
        "Offer an option that fits; do not just drop the price",
      ],
    },
    {
      q: "How do you find out what a customer needs before you offer anything?",
      good: [
        "Open questions, not yes or no questions",
        "Listen more than you talk",
        "Say it back to them before you recommend",
      ],
    },
  ],
  "conflict-resolution": [
    {
      q: "Two colleagues are arguing in front of customers. You are the senior person on shift. What do you do?",
      good: [
        "Move it away from the floor first",
        "Hear each side separately",
        "Agree what happens now, and report it if it is serious",
      ],
    },
    {
      q: "Tell me about a disagreement you had at work and how it ended.",
      good: [
        "A real example, told without blaming",
        "What you did to understand the other person's side",
        "What changed afterwards",
      ],
    },
  ],
};

/** Every skill gets a check: hand-written when we have one, general otherwise. */
export function practiceFor(slug: string, label: string): PracticeQuestion[] {
  const specific = PRACTICE[slug];
  if (specific && specific.length > 0) return specific;
  return [
    {
      q: `Tell me about the last time you used ${label}. What did you do, and how did it turn out?`,
      good: [
        "A real situation with a time and a place",
        "What you did yourself, step by step",
        "The result, with a number if you have one",
      ],
    },
    {
      q: `Someone new joins your team. How would you show them the basics of ${label}?`,
      good: [
        "The two or three things that matter most, in order",
        "A common mistake and how to avoid it",
        "How you would check that they understood",
      ],
    },
  ];
}

export function hasSpecificPractice(slug: string): boolean {
  return (PRACTICE[slug]?.length ?? 0) > 0;
}
