# DineSync owner’s guide

DineSync connects your dining room, kitchen and cashier. Guests order from a table QR code, the kitchen sees the ticket, and the cashier records the payment and keeps the receipt. Use this guide to choose a plan, set up your restaurant and practise a complete service.

## What your restaurant gains

- **Fewer handwritten handoffs.** A table order becomes a kitchen ticket with the selected dishes, quantities and options. Waiters can see when food is ready.
- **An easier menu for guests.** Guests can browse in English or Urdu, check portions and allergens, save favorites and reorder using current availability. Add your own Urdu dish details during setup.
- **A clearer bill.** The cashier can review the table’s orders, tax and service charge, then reopen the settled receipt if a guest has a question.
- **A view of service delays.** Open Manage → Insights to see waiting tickets, preparation times and unanswered requests. Sample counts show how much activity each measure represents.

## Choose a plan

These are the standard monthly prices per restaurant in Pakistani rupees. The platform administrator can agree a different fee for a particular restaurant. Confirm your restaurant’s fee with the administrator before starting.

- **Lite — PKR 2,500/month.** For cafés and counter service. Customers connect using the table QR and order from their phones. The kitchen works from one queue.
- **Pro — PKR 5,500/month.** For table service. Waiters can take orders on the floor, guests can order from the QR menu using their table code, and the kitchen uses one shared queue.
- **Enterprise — PKR 9,500/month.** For larger dining rooms and kitchens with several stations. The team can arrange tables on a floor plan and filter kitchen tickets by station, such as grill, fryer or drinks.

## Get access

1. Ask the person who manages your DineSync installation for your restaurant’s workspace link and an individual Admin account. For a new restaurant, the platform administrator creates the workspace under Restaurants → Add restaurant.
2. Open your workspace link and sign in with your restaurant code, username and password. The code (for example `kababhouse`) is shown under Manage → Staff, and each device remembers it. Staff of the main restaurant leave it empty. Check the restaurant name, especially if you manage several branches.
3. Open **Manage → Setup**. The guided steps are Restaurant, Menu, Tables, Team and Start service. You can return to them later.

## Build your menu and team

1. **Restaurant.** Enter the restaurant name and owner details. In Cashier, set the cash tax, card tax and service charge that your restaurant uses. Check them against a known example bill.
2. **Menu.** Add each dish’s name, category, price and available portions. Include a photo, description, serving size, options, dietary information and allergens where relevant. Enter Urdu names and descriptions so guests can read your own wording.
3. **Tables.** Add unique table numbers and the number of seats. Match the numbers on your screens to the signs on the actual tables.
4. **Team.** Give each person their own sign-in. Admin manages setup, checkout and records. Waiter handles the floor and guest requests. Kitchen manages preparation tickets. The platform administrator uses a separate Developer account. Anyone can change their own password with the key button beside their name, or the account button on a phone.

## Table QR codes and guest ordering

1. In the staff workspace, open **Table QR** and select the table. On a local Wi-Fi installation, point the QR host at the restaurant computer’s Wi-Fi address and port 5173. A hosted installation uses its public address.
2. Put the correct QR at each table. Scan it with a guest phone and check the restaurant name and table number. A guest at a different table should use that table’s own code.
3. On Pro and Enterprise, open the table in **Floor** when guests sit down. A guest who scans that table’s QR can then connect with one tap. If you would rather guests also enter a code, switch on **Guests need a table code** under **Manage → Settings** and have the waiter give them the table’s current code. To let guests start without waiting for a waiter, switch on **Guests can open a table by scanning** in the same place; leave it off if a photographed QR code could be misused. On Lite, guests with the table’s valid QR can connect directly.
4. Guests choose dishes and options, add a short note for the kitchen if they want one (for example “no onions”), review the cart, connect to the table and send the order. They can check its progress and request water, a waiter or the bill. A visitor without the table link should ask a team member for its QR.

## Stop spam and mistaken orders

1. **Limits.** A guest’s phone can order up to 10 of one dish and 30 items at a time, and a table can send 3 orders in 5 minutes. Change these under **Manage → Settings → Phone order limits**. Waiters have no limit.
2. **Large orders.** A phone order above PKR 10,000 shows as “Needs approval” in Floor and Cashier. Check with the table, then tap **Approve** or **Cancel order**. The kitchen sees it only after you approve it. You can change the amount in the same settings; 0 turns this off.
3. **Cancel an order.** Until the kitchen starts cooking, staff can cancel an order from the table’s order list in Floor, or under the bill in Cashier. The portions go back in stock, the bill is corrected and Manage → Activity shows who cancelled it.
4. **Stop a table.** Tap **Stop phone orders** on a table to block orders from its guests’ phones. It stays blocked, even for the next guests, until staff tap **Allow**. Waiters can still take orders there.

## Run a practice service

1. Use a training restaurant. Add one dish with a known price and stock. Open its table and scan the QR on a real guest phone.
2. Order the dish. Find the matching table, quantity and options on the kitchen tablet. Move the ticket from received to cooking, then ready. Have the waiter mark it served.
3. Request water from the phone and clear the request on the floor. Repeat the guest flow in Urdu, including Favorites and the cart on the smallest phone you expect to use.
4. Receive a practice payment in the training workflow, settle the bill in Cashier and compare the printed receipt with your expected total. Repeat once after briefly disconnecting Wi-Fi during order submission. Check that only one ticket reaches the kitchen.

## Checkout, receipts and refunds

1. Finish pending kitchen preparation. In **Cashier**, select the correct table and review ordered items, tax, service charge and the final total.
2. Receive cash or confirm approval on your physical card terminal. Select the matching payment method, confirm receipt of funds and close the table. Card processing takes place on the terminal.
3. Open **Receipts** to find the settled bill by receipt, table or payment method. Reopen it to print or share a copy.
4. For a refund, return the money through the original payment method. In **Receipts**, select the receipt and record the amount and reason. The available balance accounts for previous refunds.

## Bring guests back

1. Guests can save favorites on their device and use their previous order as a starting point for the next visit. The app checks current prices and availability.
2. To offer stamps, go to **Manage → Rewards**, choose a target of 2 to 30 stamps and describe a reward the team can fulfil. Add its Urdu wording if available.
3. A guest chooses to join and can claim one stamp for a paid table visit. The waiter checks the guest’s private card code under **Rewards** and records the reward after handing it over. A full refund removes the visit from the stamp count.
4. Read post-meal comments in **Manage → Feedback** and review preparation and response times in **Manage → Insights**. Anonymous menu and cart counts cover guests who chose to participate.

## Close the shift and recover

1. Check waiting tickets and unresolved requests, then review settled receipts and refunds. Use **Manage → Activity** to see recorded staff actions.
2. In **Manage → Backups**, check the latest snapshot. Use **Create backup** for an extra copy and **Test restore** to check that a snapshot can be opened without replacing current records.
3. The default schedule creates a local backup about every six hours while the server runs and keeps the latest 14 per restaurant. Arrange a separate protected backup destination with your administrator and practise restoring a known receipt.
4. If the restaurant computer hosts DineSync, keep it awake during service. A phone using local Wi-Fi needs the computer’s network address. A public hosted installation needs an available server and working connectivity.

## When something goes wrong

- **The QR opens the wrong table.** Check the restaurant and table on the phone. Generate the link for the correct table and replace its printed code.
- **The table code is rejected.** Ask Floor to confirm the table is open and give the current code. A reopened table has a new visit.
- **The order confirmation is missing.** Reconnect, reopen the same cart and retry the original order. Check the table’s order status before starting another order.
- **A dish is unavailable or its options changed.** Refresh the menu, adjust the affected dish and review the cart before sending it.
- **A staff member cannot sign in.** Check the restaurant code, username and password. After 5 wrong passwords, wait 5 minutes and try again. An administrator can reset a staff password in Manage → Staff. The installation administrator handles recovery of the first developer account.
