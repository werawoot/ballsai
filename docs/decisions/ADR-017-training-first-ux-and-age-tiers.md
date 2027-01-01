# ADR-017: Training-first UX, flexible by default, and features by age

Status: the owner's decisions below are agreed (4–11 Dec 2026). Everything under "Proposed" is the
assistant's reading of them, not yet confirmed by the owner. What is built says so in its decision
(14 to 16); before them there were SQL122 app mode, `/today` and `/progress/wrapped`. It extends ADR-015 (athlete MVP:
training first). Each part is built in its own PR, design first; the legal points are checked by a
lawyer before they go live.

## Context

A trace of today's code (5 Dec 2026): a new athlete who starts from the home page's training button
reaches their first *recorded* session on about the 13th screen, and trains twice to get there. The
guided first try (`/training/try`, about 5 screens) is not saved; then they sign up (`/login`, email
and code, about 3 screens), choose one of six roles and a sport (`/welcome`, 2 screens), open a
programme and pick its weekdays (`/training/[id]`, `/training/[id]/start`), and train again on a tick
list (`/training/[id]/session`). The before/after flow and the research summary the owner reviewed
were shared as an artifact ("DOENSAI user flow"); its sources are listed at the end.

## The owner's decisions (their words, 4–11 Dec 2026)

1. **Training first, competition later.** "เน้นไปที่เป็นแอพออกกำลังกายก่อนเลย แล้วค่อยปรับ ... อยากออกไปแข่งขันแล้วก็ค่อยเปลี่ยน uxui".
2. **One main page, other functions behind a menu.** "โฟกัสฟังก์ชันนี้เป็นหลักให้เข้ามาและใช้งานหน้านี้ให้ง่ายที่สุด แล้วถ้าจะใช้ฟังก์ชันอื่นค่อยมีเมนูให้เลือกว่าเตรียมออกไปแข่งขัน".
3. **Answers to the first flow questions:** the one who opens the app uses it themselves on their own
   phone ("เด็กใช้เอง"); **train first, sign up after** ("ฝึกก่อน สมัครทีหลัง"); **the app makes the
   plan from 3 answers** ("แอปจัดให้จาก 3 คำตอบ"); reminders are **phone notifications** ("แจ้งเตือนบนมือถือ").
4. **Every age, with limits for children.** "เราไม่ได้เป็นเด็กอย่างเดียวนะครับ คือรองรับทุกช่วงวัย แต่แค่ว่าถ้าเป็นเด็กเราก็ไม่อนุญาตให้ใช้ฟังก์ชันที่ไม่เหมาะสม".
   This widens decision 3's "เด็กใช้เอง": a person of any age uses the app on their own phone.
5. **Flexible, comfortable, worth coming back to.** "แอปอย่าทำให้ฟิกจนผู้ใช้อึดอัด ต้องทำให้ยืดหยุ่นให้ผู้ใช้รู้สึกสบายเวลาใช้และอยากกลับมาใช้อีก".
6. **Strava as the example.** The owner shared Strava's welcome slides ("อันนี้เป็นยูยูไอแรกที่ผมอยากให้เด็กเข้ามาเริ่มทำกิจกรรมพวกนี้ก่อน ก่อนที่จะเริ่มไปเกี่ยวกับการแข่งขัน") and its sign-up and set-up screens ("อันนี้ดูเป็นตัวอย่างนะครับ").
7. **Minimum age 11.** Asked for the app's minimum age, the owner chose "11 ปีครับ" (the assistant had
   recommended 13, with 11 as the alternative just above PDPA's line; the owner gave no other reason).

8. **Under 11: through a guardian.** Asked whether under-11s cannot use the app at all, or may use it
   once a guardian signs up or confirms for them, the owner chose the second (5 Dec 2026), knowing it
   needs a guardian system and is an exception to the AGENTS.md rule that each role can use the app
   alone first: "ข. เด็กต่ำกว่า 11 ใช้ได้ แต่ผู้ปกครองต้องสมัครหรือยืนยันให้ก่อน ... ซึ่งต้องให้คุณอนุมัติ".
   This approves that exception for children under 11 only; every other role and age keeps the rule.
9. **Look, gender, what a session records** (owner, 7 Dec 2026, verbatim: "Uxui ตามธีมเรานะครีบที่เหลือทำตามที่แนะนำได้เลย"):
   the UX/UI follows **our own theme** (ADR-014 light glass over a real pitch photo; the Strava screen
   structure stays the assistant's proposal, D); gender is not asked at set-up, only under
   "เตรียมออกไปแข่งขัน" when a competition is split by gender; a session records real minutes, drills
   done and how hard it felt. Pain is not stored (as `docs/training-flow-v1.md` rule 2); storing it,
   or treating "how hard it felt" as health data, would need its own PDPA decision.

10. **Rebuild the first experience; two modes, not mixed** (owner, 9 Dec 2026): "ช่วงแรกให้เข้ามาเนี่ยผมอยากให้คนเข้าใจว่านี่คือแอปติดตามออกกำลังกายและเป็นโค้ด ai เดินสายส่วนตัวที่คอยทำให้นักกีฬาเก่งขึ้นในทุกวัน", and competition (tournaments, venues) is a separate mode, not mixed in. Asked what a first-time visitor sees, the owner chose "เข้าโหมดฝึกเลย": everyone lands on training; "เตรียมออกไปแข่งขัน" is the way to the competition side. Asked whether the home page may move the competition side behind that menu, the owner chose "ได้ ทำตามนี้".
11. **The AI coach is a paid add-on, not free** (owner, 9 Dec 2026): "ตอนแรกเรายังไม่มีทุนยังไม่ให้ใช้ไอแต่ว่าถ้าเติมเป็นแพ็กเกจของเราแต่เราจะมีแพ็กเกจเสริมให้จ่ายแพ็คเกจไหนมีให้ใช้". Asked what its first version does, the owner chose "จัดแผน + คำแนะนำหลังฝึก" (the option offered: a weekly plan from real training and a short note after each session, without free-text chat). *Assistant's reading, to confirm:* free stays tracking and the plan the app makes by its own rules.
12. **Say the AI coach is coming, not that it exists** (owner, 9 Dec 2026): asked whether the home page should mention the AI coach now, the owner chose "บอกว่า "เร็ว ๆ นี้"": it is named as an add-on, coming soon, until it is built. *Assistant's reading, to confirm:* nothing calls the rule-based plan "AI" (AGENTS.md rule 8).

13. **No pain question before training** (owner, 11 Dec 2026): "ไม่ต้องถามว่า เจ็บไหมผมว่า". Told that
    it was the one point that stops an injured child from starting, and offered a one-line reminder
    in its place, the owner chose "ตัดทิ้งเลย": no question and no reminder line, in sessions, the
    first try and the self tests. This replaces `docs/training-flow-v1.md` rule 2.

*Built 23 Dec 2026 (owner: "คุณทำให้ผมหมดเลย"):* the first try is kept on the device at the "sign up" tap
and saved with the schedule if the person leaves it ticked (decision 3); "very hard" makes the next
session one set less per drill, and the full one is one tap away (section A). The app never raises a
session by itself: that rule waits for a coach (`docs/training/coach-review-pack.md`).

14. **One number to come back for** (owner, 24 Dec 2026: "อยากให้ใช้งานง่ายอยากใช้ทุกวัน", then "ปรับตามที่คุณคิดว่าสมควรได้เลย"
    after seeing the before/after pictures): `/today` shows the week's ring, today's session and one
    button on one phone screen. Days in a row, minutes and the calendar stay on `/progress`. "วันนี้มีเวลาน้อย"
    is the programme's first drills, one set each, in about five minutes; it counts as a session of the
    week, with its real time and no claim of drills done in full. No new points, levels or streaks on
    the training side, and effort points are not added to the Player Card.

15. **From sign-up straight to the training days** (owner, 24 Dec 2026: "แก้ทางเดินหลังสมัครให้ไปเลือกวันซ้อมได้เลยครับ"):
    someone who signs in to start a programme is not asked a role or a sport. Confirming the schedule makes
    a private athlete profile, and the page says so with a way to another role; only looking makes nothing.
    Accounts with another role are told instead. The "under 10" answer of the first try gets no shortcut.
16. **Decision 8 built** (owner, 24 Dec 2026: "ทำให้พร้อม ให้หน่อย แก้หมดนี้"): the schedule page asks the birth
    date of anyone who has none (it replaces decision 15's first tick box). Under 11, only the private
    profile is saved, and the page shows how a guardian confirms with the link that already exists
    (/guardian, sql/21). `sql/127` (Staging) and `sql/128` (the same, for Production) make the database refuse a programme, self-test or run by an athlete without a birth date, and any
    training, run, goal or self-test of an under-11 without an accepted guardian. The assistant chose the
    existing link over a new kind of child account; the owner agrees by merging. A birth date is what the
    person typed, and the wording a guardian accepts today speaks only of seeing progress: both are
    questions for the lawyer (docs/legal/privacy-terms-brief.md, 8).
17. **Nothing should make a person stop** (owner, 25 Dec 2026: "ครับแก้เลย", after a list of six findings). The
    assistant chose the details below; the owner agrees by merging.
    - *A programme ends.* Its days run by the calendar, so its last week passes for everyone. `/today` used to
      call every day after it a rest day. Now it says the programme is complete, or over with how many sessions
      were done, and offers the next programme or another round. Nothing restarts by itself. Starting any
      programme marks the ended ones `finished` (a status sql/63 already had); every check-in stays, and minutes
      and days in a row on `/profile` come from the whole history. A round chosen right after the last session
      starts tomorrow, not with a second session the same day.
    - *A session cut off.* It is kept on the phone until it is saved (`lib/training/saved-run.ts`), never sent, and
      offered again only to the same person, enrolment, day and plan; two programmes, or two people on one
      phone, do not replace each other. Time away is not counted. A finished one that never reached the
      database is offered on `/today` for six days, on its own date (sql/63 takes no later one).
    - *Opened inside LINE.* Google refuses to sign in there, so `/login` and the first try offer the phone's
      browser. The email code works in both, and is the one that keeps a first try made there
      (`docs/research/in-app-browsers-2026-12-25.md`).
18. **Leave without losing, and keep it on the phone** (owner, 26 Dec 2026: "ทำ PR และเปิดสถิติ", after a list of
    four). The assistant chose the details below; the owner agrees by merging.
    - *Stopping a programme.* The programme page says where the person stands and has a quiet "หยุดโปรแกรมนี้",
      asked once more. It marks the enrolment `stopped` (a status sql/63 already had); nothing recorded is deleted.
      The days in a row used to leave a stopped programme out, so changing programme would have gone back to 0.
      Now it asks for nothing from the day it was stopped (`updated_at`, Thai time) and keeps the days before; a
      day missed before the stop still ends the run. One that was never trained, chosen by mistake, asks for nothing
      at all once it no longer runs. Time with no programme neither adds to the run nor ends it, as after a finished
      programme. The 30-day calendar on `/progress` follows the same rule (`askedDays`), and keeps the days trained in
      the programme that was left.
    - *What only the phone holds.* A session it could not save yet goes in before the stop, because the database takes
      none for a stopped programme. Where it never will (a child under 11 whose guardian link ended), and for one half
      done today, the person reads that it will be lost before anything stops.
    - Whoever trained that day starts the next programme tomorrow (as decision 17); until then its session page does
      not open. Starting the same programme again counts from session 1.
    - *On the home screen.* `app/manifest.ts`, so Android and iPhone can keep DOENSAI like an app. It opens where
      signing in does: `/profile` is each role's own first page and sends an athlete in training mode on to `/today`
      (since 1 Jan 2027, on the owner's word, `/welcome`, which opens `/today` for a guardian, a coach and an athlete in
      training mode, and `/profile` for the others; `landingFor` in `lib/onboarding.ts`). It
      is offered on `/today` once the day's training is behind the person, never beside the start button, and never again once
      closed. No service worker (until decision 21, which has one that only shows reminders). Opened from an iPhone's icon, sign-in is by the email code only, until Google is proven to
      come back there (`docs/research/home-screen-install-2026-12-26.md`).
19. **The drill moves** (owner, 26 Dec 2026: "ท่าชุดซ้อม ไม่สวยเลย", "ทำเป็นท่า ขยับตามท่าที่กำลังฝึกด้วยดีไหม", then
    "ทำเลยคับ" after seeing three samples). First the nine drills of "บอลติดเท้า + คล่องตัว" (PR #251); the other 29
    followed on 27 Dec 2026 ("จัดไปคับ"), so all 38 move. The assistant chose the details below; the owner agrees by merging.
    - *The player.* A cartoon in the app's green with a simple face, drawn by our own 3D scene
      (`scripts/training-art/player.js`), nobody real. It replaces the faceless red mannequin, and "คลึงบอล" now has the
      sole on the ball, which the old picture did not.
    - *On the timer.* The moving drill is the big picture, in the place of the illustration, which showed another
      movement than the one being trained. It moves before the set starts and while the timer runs, and stands still on
      a pause or a rest. Lists keep still pictures.
    - The nordic shows the person who holds the ankles, and stays for sessions with a coach only.
    - *When it cannot move.* The still picture stays: no signal, a phone that cannot play it, or a device that asks for
      less motion or less data (Android's data saver), which is not sent the loop until its owner taps. A button on the
      picture stops and starts it. A solo session's loops are 343 to 519 KB in all, each fetched when its drill comes.
    - *Not all of the words are shown*: a loop shows one way of doing a drill. "เลี้ยงบอลผ่านประตู" does not show each part
      of the foot, "ออกตัว" starts only from one knee, "ซิกแซก" is the half without the ball, and the body-weight circuit
      shows two of its five exercises. The side plank shows one side, and "วิ่งเปิดสะโพกออก-เข้า" is done
      on the spot. The words beside the picture still say the rest.
    - The speed and the form are the assistant's reading of the written instructions. A licensed coach has not
      checked them (`docs/training/coach-review-pack.md` asks for it, with a link to each), and the drill pages keep "ร่าง · รอโค้ชตรวจ".
20. **A real card, a tap that answers, a reason to look in on a rest day** (owner, 26 Dec 2026: "จัดไปคับ" to a list of
    five; the 29 more moving drills followed on 27 Dec, decision 19, and reminders are decision 21). The owner agrees to the details by merging.
    - *The printed season card* is told on `/card` as "ฟังก์ชันนี้จะมาเร็ว ๆ นี้" (owner, 27 Dec 2026): a card for each season, or a print of
      one's own. It said "free after 5 matches" for a day; that is gone until the owner has decided who pays and how it is
      sent. No button, price or order exists. Buying never raises a rating,
      and the section says so. Before any card is printed: who pays, how it is handed over, and a guardian's consent to
      print a minor's name and photo, with the lawyer. Printing and handing over cards one by one grows with the number
      of players, so it is not ready for nationwide use until an organizer or a printer takes it in bulk (T78).
    - *A tap answers at once.* The tapped link dims until its page arrives, on every page and for a tab that changes only
      the query. The line at the top is thicker, green, below a phone's notch, and also on the pages without a bar.
    - *"ทายท่า" on a rest day*: one question about a drill of the next session, from the programme's own pictures and
      words. Skipping it costs nothing, nothing is scored or sent, and the answer stays on the device. The three
      self-tests were not used: they wait for a coach's sign-off and are meant for every fourth week.
21. **A reminder on training days** (owner, 27 Dec 2026: "ทำแจ้งเตือนวันซ้อมแบบปรับ 3 จุดเลยครับ"; T71, SQL129,
    `docs/research/training-reminders-2026-12-27.md`). Agreed with the owner:
    - Once a day, only on a training day with no session yet, at the time the person chose: 17:00 unless changed, and never
      between 20:00 and 07:00.
    - From 11 the athlete turns it on for themselves. **Under 11 the reminder goes to the guardian's phone**, turned on by
      the guardian on the child's page; the child's own page says who can.
    - **Asked after the first session**, never at sign-up or beside the start button: a phone that has been told no cannot be asked again.
    - **Three reminders in a row with no training and it pauses itself**, and the app asks whether to go on.
    The assistant chose the rest; the owner agrees by merging:
    - *Nothing about anyone is sent.* The push is empty; the words are on the phone and name nobody. So it cannot say how many minutes, and it
      says the same to an athlete and to a guardian. A tap opens the training still to do: one's own, then the child's page.
    - *An iPhone* gets it only once DOENSAI is on its home screen; there the page says so, and in LINE's browser it says to open Chrome or Safari.
    - *One phone, two accounts*: the last to turn it on is reminded. Signing out stops the reminders on that phone.
    - *A child who turns 11* can turn on their own; the guardian's goes on until the guardian turns it off.
    - *A reminder that reached no phone* does not count towards the three.
    - *Turned off, or the profile erased*: the time and the phones' addresses are deleted.
    - A failed push is not tried again: one missed is better than two.
22. **Other training days without starting again** (owner, 27 Dec 2026: "จัดไปคับ"; T76, SQL130). From the programme's page and
    from `/today`.
    The assistant chose the details; the owner agrees by merging:
    - Every session trained stays, and so do the days in a row: the weeks before this one stay planned as they were.
    - Of this week as many days are kept as were trained. A day of it that was missed is not held against the new days, so
      someone who chose wrong on Monday is not a day short on Wednesday.
    - The new days count from today, or from tomorrow once today is trained. The week of the change never asks for more
      sessions than the programme does, and the whole plan keeps its number of sessions, so it may end a little later.
    - The number of days a week does not change, and the rest days are kept by the same rule as at the start.
    - The reminder (decision 21) follows the new days by itself.
23. **Open to ages 11 and over first** (owner, 1 Jan 2027: "เปิดให้เด็ก 11 ปีขึ้นไปก่อนครับ"). Guardians, coaches and organizers
    open with athletes of 11 and over who have an email of their own. Under 11 follows once a guardian can add a child
    themselves (the first open point below). Before any real child uses it: the lawyer's answers on consent and terms (T25),
    database backups (T29), and one full run with real adults in each role (T40).
24. **The same age step before joining a team** (owner, 1 Jan 2027: "ทำระบบตรวจอายุก่อนเข้าทีมที่ 11 ปีเลยครับ"; T86, SQL134).
    On a team a coach sees the athlete's name, position and birth year and writes notes about them, so joining one follows decisions
    7 and 8, as training does:
    - No birth date: the page asks for it, once. 11 and over ask to join at once, as before.
    - Under 11: an accepted guardian link with its consent time first, then they may ask.
    - It holds for every way onto a team: the join link, an invitation by email and the coach's answer. It is asked on the page
      and kept in the database.
    - A refusal tells the coach only that the athlete cannot join yet, not why. The birth year shown on a request stays as it was.
    - Members of today stay, and a coach takes the members they have to a tournament without asking again.
    - A birth date is what the person typed; this does not prove an age.

## Proposed (the assistant's reading; to confirm with the owner)

### A. Flexible by default (reading of decision 5)

- Set-up questions can be skipped and changed later, **except the birth date**, which decides which
  features a person gets. An account with no birth date is treated as a minor.
- Training on another day than planned still counts, and a busy week moves the plan. *Not built:*
  today `dayStreak` and the schedule count planned days (and the same week) only.
- A short version for a short day; skipping a drill does not void the session.
- A rest day never breaks a streak (built); no guilt-tripping copy.
- Reminders: choose the time and days, pause them for a while.
- A forgotten session can be logged afterwards (built: up to 6 days back, sql/63).
- Goals can be changed at any time; training and compete mode switch both ways (built, SQL122).

Flexibility applies to the experience, never to safety: minors' data and guardian consent (AGENTS.md
rule 9) and honest numbers (rule 8) stay as they are. (The pain check was in this list until the
owner removed it, decision 13.)

### B. Training first (reading of decisions 1–3)

- The main page is training with one big "เริ่มฝึก" (today `/today`); athlete card, teams, tournaments
  and results sit behind the menu item "เตรียมออกไปแข่งขัน".
- The plan comes from 3 answers (age, what to get better at, free days); the catalogue stays
  reachable ("เปลี่ยนแผน").
- Training is guided one drill at a time (timer, voice count, skip, pause), as the first try is, and
  the app records it, instead of a tick list.
- The first session happens before signing up (decision 3); its result is kept on the device only and
  sent after sign-in. Nothing is sent before sign-up.
- Apple Health / Health Connect wait for a store app (a web app cannot read them). The owner asked
  and did not object to waiting.

### C. Features by age (reading of decisions 4 and 7)

"Child" is read as a minor under Thai law (under 20, `MINOR_UNDER` in `lib/profile-readiness.ts`).
ADR-016 uses 18+ for the adult weight features; this ADR does not change that.

| Age | Account | Features |
|---|---|---|
| Under 11 | A guardian signs up or confirms for the child first (decision 8) | Training and own results only. No feed, no comments, no public profile |
| 11–19 | Signs up alone | Training, results, a team a coach invites them to. A public profile, results others see, any feed or comments: only with recorded guardian consent (today's rule) |
| 20+ | Signs up alone | Everything; their own privacy settings |

Our limits for Strava-style features:

| Feature | 20+ | Under 20 |
|---|---|---|
| Phone number and SMS check | Optional, skippable | Not asked |
| News and promotion email | Only if they opt in (off by default) | Never sent |
| Find friends from the phone's contacts | If they allow it | No |
| Suggested people to follow | Yes | Their own coach and team only |
| Feed, likes, comments | May be public | Team, coach and guardians only; no stranger can comment |
| Use of their data in aggregate (e.g. a heat map) | If they agree, can stop | No |
| Paid subscription | If one is ever offered | Paid by a guardian, or not sold |

These limits are checked in the database (RLS or a security-definer function), not only by hiding a
button. Limit: the birth date is what the person types, so a child who gives a false age is not
caught; guardian consent and reports to an admin remain the safeguards.

### D. Strava's patterns, in our design (reading of decision 6)

Our colours and light glass (ADR-014); never Strava's logo, colours or screens.

- Welcome slides: a real photo, the real app in a phone frame, one line, one button ("เริ่มฝึกฟรี"),
  a small "เข้าสู่ระบบ". Photos follow rule 7: licensed, recorded in `docs/photo-credits.md`, no stock
  photo of a child, and never `LOGIN_ART` or any generated picture of people.
- Set-up: one question per screen, a line saying why it is asked, large option cards, the same
  "ดำเนินการต่อ" at the bottom, "ข้าม" where allowed.
- A privacy screen saying what is hidden by default (different for a minor).
- A short screen before the system's notification prompt, so a "no" is not final.
- A welcome screen with their name, then one action: "เริ่มฝึกครั้งแรก".

Draft order: welcome slides → birth date → what to get better at → free days → plan ready → first
session → result + sign up → privacy → reminders.

## Open (owner to decide)

1. **How the guardian step works for under-11s** (decided: decision 8): the guardian creates the
   child's account, or the child signs up and waits for a guardian to confirm? This is ADR-011
   phase 2 (a child without their own account), not built. Decision 16 is the first version: the
   child signs up and waits. A guardian making the child's account themselves is still open.
2. **What sits under "เตรียมออกไปแข่งขัน"**. First version (9 Dec 2026, `/compete`): what the home
   page showed before (next tournament, open tournaments, ranking, venues, organizer entry, the
   athlete card steps). The owner may change it.
3. **The AI coach package** (decisions 11–12): price, who pays for a minor (section C says a
   guardian, or not sold), the AI provider, what data leaves DOENSAI and the consent for it. Today
   the home page promises "ไม่ส่งข้อมูลเด็กให้ใครภายนอก"; an AI provider would process training
   data, so that line, the privacy notice and consent change first, with a lawyer's review, before
   any data is sent. Nothing is built until these are agreed.

## Consequences

- `MIN_ATHLETE_AGE` stays 5. Training alone is 11+, and under 11 goes through a guardian (decision 16).
- AGENTS.md's product rule notes the one exception (under 11, a guardian first).
- Feeds, comments, contact search and marketing email do not exist today; when built, they ship with
  their age checks in SQL from the first version.
- Nothing here changes consent wording or weakens `sql/guardian-consent-enforcement-v1.sql`.

## Nationwide (AGENTS.md five questions)

Each part answers them in its own PR. Known now: the guardian step for under-11s must not become a task
an admin does by hand per child (the guardian confirms in the app); phone reminders on an iPhone need the web app
added to the home screen (decision 21); the age checks are per row in RLS, so they
do not grow with the number of users.

## Sources

- PDPA section 20, English translation (verify against the Royal Gazette Thai text, which says
  "ไม่เกินสิบปี"): https://pdpathailand.com/pdpa/content_eng/article20_eng.php
- Chulalongkorn law faculty, consent capacity of minors:
  https://www.law.chula.ac.th/wp-content/uploads/2023/01/บทความวิจัย-เรื่อง-ความสามารถในการให้ความ.pdf
- Chambers, Data Protection & Privacy 2026, Thailand:
  https://chambers.com/practice-guides/guides/data-protection-privacy-2026/thailand
- Google Play Families policy: https://support.google.com/googleplay/android-developer/answer/9893335
- Strava minimum age (13 or higher by jurisdiction), eSafety guide: https://esafety.gov.au/key-topics/esafety-guide/strava
- Apple HIG, Workouts: https://developer.apple.com/design/human-interface-guidelines/workouts
- NN/g, mobile app onboarding: https://www.nngroup.com/articles/mobile-app-onboarding/
- Milne-Ives et al. 2023, behaviour change techniques and engagement:
  https://www.frontiersin.org/articles/10.3389/fpsyg.2023.1227443
- Duolingo, streak flexibility (company source): https://blog.duolingo.com/how-duolingo-streak-builds-habit
