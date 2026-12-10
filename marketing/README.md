# DineSync videos

Made on 10 November 2026. Both are vertical (1080 × 1920), 30 frames a second, with English headlines and an Urdu line under each. They carry a silent audio track so every platform accepts them; add your own music or voice in any phone editor.

| File | Length | Use |
|---|---|---|
| `DineSync-Ad.mp4` | 31.5 seconds | Reels, TikTok, Shorts, WhatsApp status |
| `DineSync-Setup-Guide.mp4` | 2 minutes 16 seconds | Send to a new restaurant owner, or post as a how-to |

## Before you publish

- **Have an Urdu speaker read every Urdu line.** They were written without a native review.
- **The restaurant, staff names and phone number on screen are sample data**, not a real customer. The dish photos come from the app's sample menu, which links to Unsplash images; swap in your own photos if you want to be certain of the rights.
- **The ad shows the standard prices** (PKR 2,500 / 5,500 / 9,500 a month) and ends with “Ask for a demo today”. It shows no phone number. Put your contact details in the ad's caption, or add them to the end card (see below).
- Platform buttons cover roughly the top 10% and bottom 20% of a vertical video. Headlines sit below the top strip; the bottom of the phone picture is the part that gets covered.

## Change the words or prices

Everything shown on screen is in `build/scenes.mjs`: headlines, Urdu lines, helper notes, prices, the closing line and how long each scene lasts.

After editing it, rebuild from the project folder:

```powershell
node marketing\build\compose.mjs
node marketing\build\render.mjs
```

`compose.mjs` needs a Chrome or Edge window started for automation, and internet access for the fonts:

```powershell
& "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" --headless=new --remote-debugging-port=9333 --user-data-dir="$env:TEMP\dinesync-video-browser" about:blank
```

`render.mjs` needs `ffmpeg`.

## Retake the app screens

`build/capture.mjs` photographs a running copy of the app at phone size. It opens tables, places orders and settles bills, so **only ever point it at a disposable demo copy, never at a restaurant with real data**. It expects a demo database started with `DINESYNC_DEMO_DATA=1`, demo accounts named `ayesha`, `bilal`, `imran` and `pilot_developer`, and a `DEMO_CREDENTIALS` file holding their shared demo password. The screens it saves are in `build/captures`.
