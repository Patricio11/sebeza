# Sebenza ads (voiced, captioned, 9:16)

One folder per ad. Each holds the finished video, a copy without music, and `SCRIPT.md`
(the exact voiceover, what is on screen, and a short checklist before posting).

| Folder | For | Idea |
|---|---|---|
| `ad-01-get-found/` | Job seekers | The CV pile, flipped: the work comes looking for you. |
| `ad-02-not-a-job-board/` | Job seekers | You do not apply. You are invited, and you choose. |
| `ad-03-your-number-stays-yours/` | Job seekers | Contact details are shared only with consent. |
| `ad-04-never-pay-for-a-job/` | Job seekers | Fee scams, then the free promise. |
| `ad-05-for-employers/` | Employers and recruiters | Search by profession, province and skills. |
| `ad-06-for-government/` | Government and policy teams | The government workspace: index, unfilled-demand skills, provinces, policy brief. A pitch, not a public ad. |
| `ad-07-your-cv-from-your-phone/` | Job seekers | The profile becomes a CV you can save as a PDF, plus the share link. |
| `ad-08-know-what-to-learn-next/` | Job seekers and students | Career Compass: one clear next step and the quick check. |
| `ad-09-pass-it-on/` | Existing members | The WhatsApp share card. |
| `ad-10-one-link-shortlist/` | Recruiters and employers | Shortlist links: the people who said yes, sent to the client in one private link. Shortlist links were switched on in production on 2026-12-14. |

Ads 02 to 10 are drafts. Nothing here is posted anywhere. All ten were rebuilt on 2026-12-13
with the clean-cut builder (see below); the voice for 01 to 09 was generated again in that
rebuild, so listen to each one before it goes out.

## How they are made

`src/make.mjs` builds an ad from `src/specs/<id>.json`:

- Motion graphics are HTML scenes recorded with Playwright.
- The phone shows clean recordings of the REAL app (`src/clips/`), recorded against the
  disposable test database only (`src/serve-test.mjs`, then `src/record-clips-1.mjs` to
  `src/record-clips-4.mjs`). Never record against the live register. A recorder that changes
  the test database to stage a scene (a made-up agency name, a flag, a vacancy) puts it back
  when it finishes.
- Cuts between phone clips: each clip stays on a little past its cut with the next one drawn
  over it, and every clip is put on the same frame times as the background. Without both, a
  cut can show one frame of the empty phone screen. After a rebuild, scan the result for a
  one-frame jump in brightness before trusting it.
- The voice is a Microsoft South African neural voice (`src/voice.py`, needs `edge-tts`).
  The script text is sent to Microsoft to be spoken.
- The music is an original bed made by `src/music.py` (needs `numpy`). No samples.
- Captions follow the voice word by word.

```bash
# python with edge-tts and numpy installed
AD_PYTHON=/path/to/python node docs/social_media/videos/ads/src/make.mjs ad-02-not-a-job-board

# rebuild the picture only, keeping the voice and graphics already in src/.work/
SKIP_VOICE=1 SKIP_GFX=1 AD_PYTHON=/path/to/python node docs/social_media/videos/ads/src/make.mjs ad-02-not-a-job-board
```

`src/.work/` holds the build leftovers (voice, graphics, music) and is git-ignored. If it is
empty, the first build makes the voice again.

## Rules for every ad

- No number of users or hires, no promise of a job, no testimonials.
- Every line must describe something switched on today.
- Sebenza is not a job board: employers search and invite, seekers choose.
- No em-dashes in any on-screen text.
