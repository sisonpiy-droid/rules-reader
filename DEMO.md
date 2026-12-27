# Demo video script (3:00 max)

Judging weights: idea, development and feasibility 40 · UI/UX 25 · deployment and implementation 15 · explanation and presentation 10 · quiz 10.

The video has to prove four things: the problem is real, the agent really is an agent, the interface is clean, and the thing is deployed and working. Record the screen, no slides except the first three seconds.

## 0:00 - 0:15 | The problem, in one true example

Say: "On 26 December this listing told us one round had expired and another was a thirty-minute window at nine in the morning. The organiser's own text on the same page said that round ran for three days. One reading costs you a deadline. The other gives you a night to build."

Show: the listing, then the two conflicting pieces of text on it, highlighted.

## 0:15 - 0:45 | It is an agent, and you can watch it work

Paste the URL. Hit "Read it".

Talk over the trace as it fills: "It fetches the page. The page is client-rendered, so it gets an empty shell, notices that, and re-reads through a renderer. Then it pulls every date, decides what each one means from the words around it, cross-checks them, and looks for a submission portal it should follow."

Show: the trace, step by step, including `plan_fallback` and `fetch_rendered`. This is the 40% and the 15% in one shot.

## 0:45 - 1:30 | The answer a person can act on

Stop on the result.

- The deadline, in IST, with the line it came from and the page's own timezone noted. "The page said 06:30 PST. It is 8:00 PM IST tonight."
- The contradiction panel. "The badge says expired. The organiser's prose says the round is open until this evening. The agent says trust the prose and confirm on the portal."
- What has to exist: public repo, live link, three-minute video. Fee, team size, format, prizes.
- The checklist, with "submit a working version early" at the bottom.

Say: "Nothing here is a guess. Every line traces back to the page."

## 1:30 - 2:05 | Second page, a different failure

Run the fixture page: the widget says "Round Expired" while the prose says Round 1 closes tonight and Round 2 closes in three days.

Say: "It picks the next date you have to act on, not the last date on the page, and it says so when the page disagrees with itself."

Show: deadline 26 Dec 11:59 PM, high confidence, the expired-vs-open conflict.

## 2:05 - 2:35 | Deployment

Show the URL in the address bar (the GitHub Pages address). Say: "This is a static deployment: no server, no API key, no account. The same agent module runs in the page. The trace changes one line to show it."

Optionally show `?url=...&auto=1` producing a shareable result link.

## 2:35 - 3:00 | Why it is worth having

Say: "Every listing on Unstop, Devpost or a careers page has a real deadline and a stated one. This reads both, shows the difference, and turns it into a checklist. It does not submit anything: the last step stays with the person."

Close on the result page.

## Production notes

- Record at 1280x800, browser at 100% zoom, no other tabs.
- Pre-run both URLs once so the renderer is warm; the second run takes about a second.
- The video lives as a public link (YouTube unlisted or a Drive link with anyone-with-the-link access). The submission form takes a link, not a file.
- 2:50 is a better target than 3:00. Judges stop at three minutes.
