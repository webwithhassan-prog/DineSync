# DineSync design notes

The public pages (`frontend/src/views/owner.css`) and the staff app (`frontend/src/ui.css`) share one brand.
Keep new screens inside these rules.

## Logo
- Mark: three QR-code corner squares and a plate in the fourth corner ("scan" + "dine").
  Component: `LogoMark` in `frontend/src/components/Ui.jsx`; tab icon: `frontend/public/favicon.svg`.
- Lines use the current text colour; the plate centre is terracotta.
- Always on a deep-green or cream tile with rounded corners. Never recolour the squares, stretch the mark or add effects.
- Wordmark: "Dine" in ink, "Sync" in sage green, Plus Jakarta Sans 800.

## Colour
| Role | Value |
|---|---|
| Paper (page background) | `#faf8f1` |
| Card | `#fffcf6` |
| Ink (text, dark bands, primary buttons) | `#193b32` |
| Band surface on dark | `#22493c` |
| Muted text | `#53665d` (on dark: `#b9c8bd`) |
| Lines | `#d8dfd3` |
| Sage accent | `#61794f` / `#6f8a5c` |
| Terracotta accent (kickers, icons on dark, logo plate) | `#a55f3a` on light, `#e08a55` / `#e7a57c` on dark |
| WhatsApp button | `#1f6b45` |
| Table states | cooking `#f3e3b8`, ready `#cfe7c6`, bill `#f6dccb`, water `#d6e6f2` |

## Type
- Headlines: Fraunces (Georgia fallback), regular weight, tight tracking (-0.045em). Italic for the second line of a headline.
- Body and UI: Plus Jakarta Sans. Monospace details (ticket numbers, timers): Consolas.
- Kicker above each section: 11px uppercase, 0.12em tracking, with a short terracotta rule.

## Shape and spacing
- Radius: 10px buttons, 12-18px cards, 28px for large bands and the hero scene (20px on phones).
- Content width 1160px; section padding `clamp(40px, 5vw, 72px)`.
- Rhythm: light sections on paper, with two dark green bands (roles, closing call to action). Avoid more than two dark bands per page.

## Motion
- Only the hero scene moves: it steps Table, Kitchen, Cashier every 4.2s, pauses on hover or focus,
  stops once a visitor picks a stage, and never moves with "reduce motion" switched on.

## Content rules
- No emoji; line icons from lucide-react only.
- No invented numbers, customers or reviews. Preview screens use the demo restaurant's real dishes and prices.

## Staff screens and phones

- Staff screens use the same greens and off-whites through Tailwind's `zinc` and `emerald` scales. Don't add other greys.
- Small text on white or off-white uses `zinc-500` or darker. On the dark kitchen, use `zinc-400` or lighter.
- Touch targets are at least 44px tall on phones. Note chips are 36px, the minimum.
- Pop-up alerts appear at the top on phones, so they never cover the buttons at thumb height.
- Note chips: rounded pills, white with a light border. When selected they turn forest green (#193b32) with a check icon.

## Printed QR cards

Card art lives in `components/QrCardArt.jsx` as SVG in millimetre units, so the screen preview, Print, PDF, PNG and SVG are the same drawing. Forest style uses #193b32 with a #c8794a accent rule, and the QR always sits on a white tile with rounded corners for scanning contrast. Type: Fraunces for the restaurant name and table number, Plus Jakarta Sans for labels, Noto Nastaliq Urdu for Urdu. Keep the QR at least 3.5 cm wide in any new format.
