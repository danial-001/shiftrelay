# LinkedIn post draft: ShiftRelay (05/50, repository folder 06)

**Attach** `shiftrelay-demo.mp4` with `shiftrelay-video-cover.png` as the video thumbnail. Set the audience to Anyone.
**Before posting:** the Live and Source links below go live only after the deploy and the public repo (not done yet).

---

🚀 Project 05/50: ShiftRelay

At 06:00 on a car assembly line, the night shift lead goes home, and what they knew goes with them. A torque tool reads low, so "Re-calibrate the nutrunner" goes on the shift board. It gets copied to the next shift, then the next. Four signatures later, nobody owns it and the morning shift is still building cars on that tool. ShiftRelay is a shift handover console that makes that impossible to miss.

What it does
• A live line map: every station coloured by its andon light (Stop, Warn, Note, Run), with Stop stations pulsing
• Every open issue is handed over with a summary, actions that have an owner and a time, and "if this happens → do this" plans
• Anything passed on unresolved is counted. Three handovers in a row and it shows as STUCK, with the shift-by-shift trail behind it
• The incoming lead must open every station and say the plan back in their own words for each Stop and Warn before they can sign
• Once signed, the handover is sealed. Mistakes get a correction underneath, and the original stays

Key engineering decision
History can't be rewritten, and the database itself enforces it. PostgreSQL triggers refuse any change to a signed handover, even a raw SQL UPDATE, and a deferred trigger blocks signing while a Stop or Warn station has no read-back. The "carried 4×" count is never stored or typed. It is computed in SQL from the sealed history, and a property-based test checks it against a plain Python version on 200 random histories. Each seal is a hash of the handover plus the previous seal, so one click re-checks the whole chain.

Built with React + TypeScript, Django REST Framework and PostgreSQL, deployed on Vercel with Neon. Covered by unit tests, integration tests on a real Postgres (including two shift leads signing at the same moment), and end-to-end tests in Chromium, WebKit and Firefox with automated accessibility checks.

Open the example plant and you start as the morning shift lead, mid-handover. Northgate Motors and its people are fictional. Photo: Lenny Kuhne on Unsplash.

🔗 Live: https://shiftrelay-danialwajahat.vercel.app
💻 Source code: https://github.com/danial-001/shiftrelay

#BuildInPublic #SoftwareEngineering #Django #PostgreSQL #React #Manufacturing
