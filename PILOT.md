# DineSync phone and tablet pilot

Run this once on real devices before the first live service, and again after moving to a new host. Use a training restaurant, never a restaurant with real sales. Tick each line only after seeing the result yourself. Write down anything that fails with the device, browser and screen shown.

The automated suites and the 10 November 2026 browser dry run (see [DineSync-Handoff.md](DineSync-Handoff.md)) cover logic and layout in an emulated phone. They do not cover a real camera scan, touch input, a real Wi-Fi drop, kitchen sound or a printer. Those are what this checklist is for.

## Before you start

- [ ] A training restaurant exists under **Restaurants → Add restaurant**, with its own Admin, Waiter and Kitchen accounts.
- [ ] One practice dish has a known price and a stock of 3. Write the price down. Give it an Urdu name and description.
- [ ] Tax and service charge are set in **Cashier**. Work out the expected total for one portion by hand and write it down.
- [ ] The app is running from `run.bat` (local Wi-Fi) or on the hosted address. On local Wi-Fi, the **Table QR** host is the phone address `run.bat` shows, for example `192.168.1.20:5173`.
- [ ] You have a guest phone (the smallest one you expect guests to use), a staff tablet and the receipt printer. All are on the same network as the server.

## 1. QR entry

- [ ] Print or display the QR for the practice table from **Table QR**. Scan it with the guest phone's camera.
- [ ] The phone shows the training restaurant's name and the correct table number.
- [ ] The address still contains both `restaurant=` and `qr=`.
- [ ] A link with the `qr` value removed or changed does not connect to the table without the table code.
- [ ] On Pro and Enterprise: scanning the QR of a table that staff have **not** opened shows “This table is not open yet”.

## 2. Guest order in English

- [ ] On Pro or Enterprise: the waiter opens the table in **Floor**, and the guest connects with one tap after scanning its QR. On Lite: the QR connects directly.
- [ ] If you use **Guests need a table code** (Cashier → Tax & Settings): switch it on, scan again on a fresh phone, and check that the four-digit code is asked for and a wrong code is rejected.
- [ ] Open the practice dish. Portion, description, allergens and options are readable without zooming.
- [ ] Add one portion, review the cart and send the order. A confirmation appears and order tracking shows the round.
- [ ] Close the browser tab, scan the QR again and confirm the order is still tracked.

## 3. Kitchen and floor

- [ ] The ticket appears on the kitchen tablet within a few seconds, with the right table, quantity and options.
- [ ] The new-ticket sound plays on the kitchen tablet at service volume. (Tap the screen once after loading; browsers block sound until the first touch.)
- [ ] Move the ticket to cooking, then ready. The guest phone shows each change.
- [ ] The waiter sees the ready ticket and marks it served.
- [ ] From the phone, request water. The request shows on the floor screen. Clear it and confirm it disappears from the phone.

## 4. Urdu and small screens

- [ ] Switch the guest phone to Urdu. Text runs right to left and the practice dish shows your Urdu name.
- [ ] The **Favorites** control and category filters fit on one screen width. Nothing is cut off and the page does not scroll sideways.
- [ ] Mark the dish as a favorite, filter by Favorites, then open the cart. Buttons are large enough to tap with a thumb.
- [ ] Rotate the phone to landscape and back. The cart button and dialogs stay reachable.

## 5. Wi-Fi interruption

- [ ] Add one portion to the cart. Turn the phone's Wi-Fi off, then press send.
- [ ] The phone shows a connection warning, not a success message, and the cart is kept.
- [ ] Turn Wi-Fi back on and retry the same cart.
- [ ] Count the kitchen tickets for that round. There must be exactly **one**. Stock for the dish dropped by one, not two.
- [ ] Repeat once, switching Wi-Fi off just *after* pressing send. Again count exactly one ticket.

## 6. Checkout and printed receipt

- [ ] All tickets are served. In **Cashier**, open the practice table. Items, tax, service charge and total match your hand calculation.
- [ ] Record a practice cash payment and close the table.
- [ ] Print the receipt. Compare restaurant name, table, items, tax, service charge and total with the screen. Check that nothing is cut off at the paper edge.
- [ ] Reopen the receipt from **Receipts** and print it again. The totals are identical.
- [ ] Record a small practice refund with a reason. The remaining refundable balance is reduced by that amount.
- [ ] The guest phone shows the settled receipt and the feedback form. Submit feedback and find it under **Manage → Feedback**.

## 7. Recovery

- [ ] In **Manage → Backups**, choose **Create verified backup now**, then **Test restore** on that snapshot. Both report success.
- [ ] If a separate backup destination is configured, its status shows a verified copy. Open the destination and confirm the file is there.
- [ ] Stop the app with `stop.bat` and start it with `run.bat`. The practice receipt is still listed under **Receipts**.

## Sign-off

| Item | Value |
|---|---|
| Date | |
| Tested by | |
| Guest phone and browser | |
| Staff tablet and browser | |
| Printer | |
| Failures found | |
| Ready for live service? | |

Do not start live service with an unticked line in sections 1, 5 or 6. Remove or pause the training restaurant afterwards so its practice sales are not confused with real ones.
