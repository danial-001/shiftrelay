# ShiftRelay launch pack

For LinkedIn, upload `shiftrelay-demo.mp4` and set `shiftrelay-video-cover.png` as the video thumbnail. Set the audience to **Anyone**. The post copy is in [linkedin-post.md](linkedin-post.md). Its Live and Source links work only after the deploy and the public repo exist.

| File | Use |
| --- | --- |
| [shiftrelay-demo.mp4](shiftrelay-demo.mp4) | The story video: 1920 × 1080 at 60 fps, rendered frame by frame (no screen-recording stutter) |
| [shiftrelay-video-cover.png](shiftrelay-video-cover.png) | 1920 × 1080 thumbnail: "One fault. Four shifts. STUCK 4×" over the real console |
| [shiftrelay-video-cover@2x.png](shiftrelay-video-cover@2x.png) | 3840 × 2160 export of the same cover |
| [screenshot-signin.png](screenshot-signin.png) | Sign-in: the problem over the credited assembly-line photo |
| [screenshot-console.png](screenshot-console.png) | Line console mid-handover, with C-14 Stuck 4× |
| [screenshot-sealed.png](screenshot-sealed.png) | After signing: the sealed plate and a correction under the original |
| [screenshot-history.png](screenshot-history.png) | Handovers with "21 handovers, chain intact" |
| [screenshot-insights.png](screenshot-insights.png) | Trends: most carried actions, time to close, late acknowledgements |

## What the video shows

There is no code on screen. The story runs:

1. **Hook:** the assembly-line photo and a clock flipping 05:59 → 06:00, then "The night lead goes home. What they knew about C-14 goes with them."
2. **The problem:** "C-14 reads low. Re-calibrate." appears on four shift cards, each one signed. Meanwhile the torque line sinks under the 118 Nm limit, and the count reaches "Passed on 4×".
3. **Title:** ShiftRelay, shift handover for car assembly lines.
4. **The console:**
   - it tilts in;
   - the camera glides over the line map (C-14 pulses), then the Stuck 4× card;
   - then the torque chart, then the trail behind "stuck".
5. **Taking the line:** the R key reads each station, then the read-back is typed in.
6. **Signing:** a click on Acknowledge and the seal plate stamps in. The plain message for a refused edit appears.
7. **Correction:** the correction sits under the original.
8. **Chain check:** every seal is re-checked.
9. **End card,** with the photo credit.

## Recording (local only)

The app runs on a local "recording clock" so the handover happens at 06:04 plant time. Production refuses this setting.

```powershell
$env:SHIFTRELAY_DEMO_CLOCK = '2026-12-07T05:04:20+00:00'; .venv\Scripts\python server\manage.py runserver 127.0.0.1:8291 --noreload
npm run dev                              # another terminal
node scripts/capture-video.mjs           # 2× screenshots + element positions into video/public/shots
cd video; npm run render                 # Remotion, 60 fps H.264
```

Photo credit: Lenny Kuhne on Unsplash, shown on the sign-in page, in the README and on the video's end card.
