# SEBENZA · SHORT-VIDEO BANK (one script, three platforms)
**12 scripted shorts, 15-40s each. Every video posts to TikTok, YouTube Shorts, AND Instagram
Reels from the same file. Write once, publish three times.**

> **Eleven of twelve are produced** by the machine pipeline in `../videos/` (see its README):
> V1, V2, V3 (real 3G throttle), V4 (real test run), V5, V6, V7, V8, V9 (the really-translated
> UI; publish after the translation review signs off), V10, V12. All silent by design: add a
> calm instrumental in the TikTok/IG editor when posting, and set each video's cover from
> `assets/`. Only **V11** (the build-log series) remains: film an episode whenever something
> real ships.

*Production rules for all of them: vertical 9:16, phone or screen-recording, captioned on-screen
(most people watch muted), our palette for text overlays (cream/gold on dark, ink on cream), no
faces for now, no meme audio, no dancing. Calm instrumental sound beds are fine; the honesty IS
the aesthetic. No em-dashes in any overlay text. Never show real user PII: use the seeded
showcase data on a local/dev build, never the live register.*

> **The hook rule:** the first 1.5 seconds decide everything. Every script below opens with its
> hook text already on screen, big, before anything else happens.

---

## THE SCRIPTS

### V1 · The search, live (15s)
**Hook (on screen, frame one):** "Watch talent become findable."
**Beats:** screen recording: type "electrician" + pick Gauteng → results appear → freshness
chips visible → slow scroll.
**Overlays:** "Real people. Real skills. Near you." → end card: "Sebenza · sebenzasa.com"
**Caption:** Watch talent become findable. This is Sebenza: search by skill and place, see real
people ready to work. 🇿🇦 #Sebenza #SebenzaSA #Jobs
**Cover:** `assets/cover-v1-search.png`

### V2 · It tells you what to learn next (20s)
**Hook:** "No one tells you WHICH skill gets you hired. This does."
**Beats:** Career Compass on screen → skills gap appears → "learn next" recommendation with a
real SA route (SETA/TVET).
**Overlays:** "What employers near you actually want" → "vs what you have" → "and how to close
the gap, free."
**Caption:** Most platforms help you find a job. This one helps you become more employable.
#Sebenza #SkillsDevelopment #YouthEmployment
**Cover:** `assets/cover-v2-learn.png`

> **Truth check, 2026-12-06.** V2's overlay "What employers near you actually want" is not
> true in production yet: no verified employer has searched, and the compass runs on role
> routes. Hold V2 (or re-cut it with "What your role expects" → "vs what you have" → "one
> next step") until real employer demand exists. The compass screens in it are also the old
> layout.

### V3 · Built for a R1500 phone (15s)
**Hook:** "We built this for a R1500 phone on 3G. On purpose."
**Beats:** budget Android in hand (screen only), throttled connection, Sebenza loading fast,
smooth scrolling.
**Overlays:** "No heavy graphics." → "No airtime-eating animations." → "Fast and fair beats
flashy."
**Caption:** The people who need this most are on entry-level phones and expensive data. So
that's the phone we build for. #Sebenza #SAtech #Mzansi
**Cover:** `assets/cover-v3-phone.png`

### V4 · The boring work (15s)
**Hook:** "The boring work that keeps your data safe."
**Beats:** terminal running the test suite → hundreds of tests going green → the count ticking
up.
**Overlays:** "Every change, tested." → "Your data, encrypted." → "Boring on purpose."
**Caption:** Nobody posts about security testing. But for a platform holding real people's
information, it's the part that matters most. #Sebenza #BuildInPublic #SAtech
**Cover:** `assets/cover-v4-tests.png`

### V5 · "To work." (10s, the anthem)
**Hook:** the intro card itself.
**Beats:** screen-record the intro card with a slow zoom → text appears in rhythm: "Sebenza." /
"isiZulu. isiXhosa." / "To work."
**Overlays:** built into the card.
**Caption:** One word, understood across the country. 🇿🇦 #Sebenza #SebenzaSA #Mzansi
**Cover:** `assets/cover-v5-towork.png` · **Pin this one on TikTok and IG.**

### V6 · One CV in a pile of 400 (20s, text-driven)
**Hook:** "POV: your CV is number 347 in the pile."
**Beats:** pure text-on-screen storytelling over a slow dark background: "You spent hours on
it." → "It was never opened." → beat → "So we flipped it." → "Employers search. YOU get found."
**Caption:** What if you never had to apply into the void again? That's the whole idea.
#Sebenza #Jobs #FutureOfWork
**Cover:** none needed (text-first video)

### V7 · Job scam red flags (25s, VALUE)
**Hook:** "3 signs a job offer is a scam. 🚩"
**Beats:** text-on-screen list, one per beat: "1. They ask for a 'registration fee'." →
"2. Payment before training." → "3. Pressure to pay TODAY." → end: "A real employer NEVER asks
you to pay. Share this."
**Caption:** Protect yourself and share this with someone job-hunting. A real employer will
never ask you to pay for a job. #JobScams #StaySafe #JobSeekersSA
**Cover:** reuse `../instagram/assets/story-scam-warning.png`

### V8 · What "verified" actually means (20s)
**Hook:** "Most platforms fake this badge."
**Beats:** screen recording of a profile: unverified state shown honestly → what a real
verification looks like → the freshness chip.
**Overlays:** "If we didn't check it, it says unverified." → "When it's old, we say so." →
"Trust is the whole product."
**Caption:** In a world of fake badges we do the opposite. #Sebenza #Trust #SAtech
**Cover:** `assets/cover-v8-verified.png`

### V9 · One profile, four languages (15s)
**Hook:** "Your profile. In your language."
**Beats:** the locale switcher: English → isiZulu → isiXhosa → Afrikaans, same page morphing.
**Overlays:** language names appear as the UI switches.
**Caption:** English, isiZulu, isiXhosa, Afrikaans. Built for the real South Africa. 🇿🇦
#Sebenza #Mzansi #SouthAfrica
**Cover:** `assets/cover-v9-languages.png`

### V10 · The skills map (20s)
**Hook:** "South Africa can't see its own skills gaps. Until now."
**Beats:** the insights dashboard (aggregate, anonymised): demand by province → a shortage
signal.
**Overlays:** "Which skills employers can't find" → "Where" → "Live, not last year's survey."
**Caption:** Every search quietly maps what the country needs. That picture could change how we
fix unemployment. #Sebenza #FutureOfWork #SkillsDevelopment
**Cover:** `assets/cover-v10-map.png`

### V11 · Building, day by day (repeatable series, 15s each)
**Hook:** "Building South Africa's talent platform. Day ___."
**Beats:** one real build moment per episode: a migration applying, a bug dying, a feature
appearing. Terminal + editor b-roll.
**Overlays:** one line about what happened today, plain language.
**Caption:** rotates; always honest, always specific.
*This is the retention series: same hook format every time, so followers recognise it.*

### V12 · Free means free (15s, text-driven)
**Hook:** "What Sebenza costs a job-seeker:"
**Beats:** big "R0" lands on screen → "No fees." → "No paying to be seen." → "Not now. Not
ever." → end card.
**Caption:** If you're looking for work you will never pay us a cent. Charging desperate people
is not a business model, it's exploitation. #Sebenza #FreeForJobSeekers #Mzansi
**Cover:** reuse `../instagram/assets/story-free-always.png`

### V13 · You get found (22s)
**Hook:** "You don't apply. They come to you."
**Beats:** a real employer on the public /search, signed in. Ticks four developers one by one
and the selection bar rises with the count. Taps Invite, the dialog opens, picks the Senior
Software Engineer vacancy, types a short personal note, sends. The result line lands: three
invitations sent, and one person who could not be invited.
**Overlays:** "A real employer, searching a skill and a city." → "She picks the people she
wants." → "One vacancy. A note in her own words." → "Some can't be invited. Consent isn't
optional here."
**Caption:** On most platforms your CV disappears into a pile. Here an employer searches, finds
you, and asks. And if you never gave permission to be matched, you simply don't get invited.
That's not a setting we hid, it's the whole design. #Sebenza #YouGetFound #Jobs #SouthAfrica
### V14 · The other side of that invite (20s)
**Hook:** "This is the other side of that invite."
**Beats:** the same invitation V13 just sent, opened by the person who received it. Who it is
from, the role, the pay band, the date he has to answer by, the vacancy spec frozen at the
moment it was sent. Then Accept, Accept with notice, Decline. Nothing is clicked.
**Overlays:** "He never applied. He was found." → "The role, the pay, and how long he has." →
"Accept, or don't. His call, not ours."
**Caption:** He never applied for this. An employer searched, found him, and asked. Now it is
his decision, and declining costs him nothing: it never touches how he shows up in search.
That is the part most platforms get backwards. #Sebenza #YouGetFound #Jobs #SouthAfrica
*Pairs with V13, post it the day after. Filming note: V14 opens the invitation V13 creates, so
they must be recorded together, in order, against a freshly seeded test database.*

### V15 · Highlight SA citizens (23s)
**Hook:** "One tap groups South Africans first."
**Beats:** the real /search: results for "developer" → open filters → tick "Highlight SA
citizens" → the results regroup with the citizen treatment, nobody disappears.
**Overlays:** "Employers sometimes must hire local. So we made it honest." → "A highlight. Not
a filter." → "SA citizens grouped first. Nobody removed." → "Nationality is shown, never a
barrier."
**Caption:** Employers sometimes need to hire local. So we built the honest version: one tap
groups South African citizens first, and nobody is removed from the results. Matched by skill
and place, always. #Sebenza #SouthAfrica #Jobs
**Cover:** none needed (opens on the real product)

### V16 · The interview, on the record (38s)
**Hook:** "Interviews used to happen over WhatsApp. Not any more."
**Beats:** the real scheduling flow, both chairs: the employer opens an accepted candidate's
row → date, time, format, place and instructions in one card → Schedule. Then the candidate's
side: the same invitation, every detail, add-to-calendar, one tap to Confirm.
**Overlays:** "An accepted candidate, waiting on a time." → "Date, time, format, place,
instructions. One card." → "Sent. The candidate gets every detail, instantly." → "When, where,
what to bring. Add to calendar, one tap." → "Confirmed. Both sides see the same facts."
**Caption:** The interview is the most human step of hiring, and it used to happen off the
record. Now the details live in one card, the candidate confirms with one tap, and both sides
see the same facts. #Sebenza #Jobs #Hiring
**Cover:** none needed (opens on the real product)
*Records against the seeded test DB; the block clears prior interviews first (the
one-active-per-invitation index refuses a second take otherwise).*

### V17 · From attended to hired (25s)
**Hook:** "The interview happened. Then what?"
**Beats:** the interviews agenda asks the one honest question, "Did they attend?" → Attended →
the row becomes "Log this hire" → the dossier's mark-as-hired card with the vacancy already
attached.
**Overlays:** "One honest question: did they attend?" → "Attended becomes a doorway: Log this
hire." → "The vacancy rides along. Role, date, done." → "A hire only counts when it's
confirmed. That's the rule."
**Caption:** Most platforms lose the story after the interview. Here attendance is recorded
honestly and an attended interview becomes a confirmed hire on the national record. A hire only
counts when it's confirmed. #Sebenza #Jobs #SouthAfrica
**Cover:** none needed (opens on the real product)
*Pairs with V16, post it soon after. Staged: a confirmed past interview + the contact reveal
the real flow would have required.*

*This is the other half of V6's promise. V6 says employers search and you get found; this one
shows it happening. The closing line is the point: the product says out loud, on screen, that
someone could not be invited because they never consented.*

---

### V18 · One question (15s, VALUE; draft, not recorded)
**Hook:** "Your till is R50 short. What do you do?"
**Beats:** the question fills the screen (2s hold so people answer in their heads) → tap
"Show what a good answer covers" on the Career compass Quick check → the three points tick in
→ tap "I could answer that".
**Overlays:** "Answer first." → "Now check yourself." → "A new question every week."
**Caption:** Interview question of the week. How would you answer? #Sebenza #InterviewTips
#JobSeekersSA
**Cover:** to mint (`assets/cover-v18-question.png`), the question as the one line.
**Gate:** record on the seeded harness only after role routes are on in production. Pairs
with FB post 31; a new question each week makes this the cheapest repeatable series we have.

## PUBLISHING MATRIX

| Platform | Where | Notes |
|---|---|---|
| TikTok | main feed | native captions + 3-5 hashtags; cover card set as the thumbnail so the profile grid stays branded |
| YouTube Shorts | Shorts shelf | title + description from `../youtube/SEBENZA_YT_START_HERE.md` §Shorts; same video file |
| Instagram Reels | Reels tab | caption trimmed hook-first; shares the IG feed hashtag rules |

Order of posting: V5 (anthem) first everywhere, then V1, then alternate one product video with
one text-driven or VALUE video. V11 (the build series) starts whenever there's a real moment
and repeats forever.
