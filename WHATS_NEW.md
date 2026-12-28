# What's new in GRIDGO Client

Each GRIDGO Client release carries a short list of plain-language notes. The app shows them in the update prompt and on the Notifications card, under "What's new in <version>", and keeps every release below in Settings > What's new.

Each release heading carries a label for the kind of release, in brackets:

- **New feature**: the release adds something a client can now do.
- **Improvement**: something a client already did works or reads better.
- **Fix**: something that was broken now works.

A release takes the biggest kind among its notes (see [`whats-new/README.md`](whats-new/README.md)). The version numbers stay as CI writes them; the label is not part of the version. There is no beta channel, so there is no Beta label.

Nothing here is technical or private. A client reads it on their phone.

## Unreleased

Changes that have merged but are not released yet. Each one is a file in [`whats-new/`](whats-new/README.md). When a release ships, `.github/workflows/android-release.yml` does two things:

- It copies these notes into the release body, under `## What's new`.
- It moves them below, under that version's heading.

<!-- CI adds each release below this line. -->

## 1.0.1323 (Improvement)

- Getting started now follows the print you pick, from file check to your door, with moving drawings.

## 1.0.1317 (Improvement)

- Each order now has Status, Details and Help tabs, with what you need to do next shown first.
- Drag or tap to rank cost, speed, quality and distance, for every order or just one job.
- Choose your theme, browse illustrated print options and see what’s due on each order.
- Longer texts on iPhone no longer lose their last line.
- If GRIDGO starts without internet, it now returns to Home by itself when your connection is back.
- Content now scrolls right up to the bottom navigation bar without a blank strip above it.
- On Android, your payment receipt and reference stay in checkout if the phone closes GRIDGO while you pick the photo.
- Adding a photo in Your details opens your photo library on iPhone again.
- The Update completed message no longer turns invisible and blocks your next tap.
- A link to an order, Settings or a group invite now opens that page, even when GRIDGO was closed.

## 1.0.1200 (Improvement)

- Alerts now matches the tab name across the app, and cancelled jobs show Cancelled instead of pickup wording.
- Removing an Express file now keeps Undo available longer when a screen reader is on.
- Checkout now highlights your total and Place order on a high-contrast job ticket.
- Live delivery tracking now puts your rider status, steps and actions on a high-contrast job ticket.
- Orders now highlights the job waiting on you on a high-contrast ticket and lists other jobs in clean hairline rows.
- Account now puts Member card on a high-contrast ticket, folds Founding User to one row, and lifts Invite a friend up.
- Home now stays readable with no clipped labels or split words at large phone text sizes.
- Organization officers can now crop large or non-square photos when uploading a partner logo.

## 1.0.1185 (New feature)

- You can finish signing up after a restart and complete the extra check when changing your password.
- Orders no longer say "Payment confirmed" before you pay in cash or before GRIDGO confirms your receipt.
- Adding an exact colour as CMYK no longer stops the app.
- Payment labels on your orders, receipts and payment checks now say what really happened, including for cash.
- At larger text sizes you can scroll to every field and button when you send a payment receipt.
- With large text, Express pickup and payment screens show their headings, steps and amounts in full.
- While you type a receipt reference for an Express order, the Send button stays above the keyboard.
- With large text, the welcome screen shows its buttons in full, and Sign In stays above the keyboard.
- Finished orders get their own section in Orders and show when they were delivered, not a ready time still to come.
- A completed order leads with Completed, and its progress card stays readable at large text.
- A long order number now wraps inside its tag, and a finished job no longer says it is waiting for a photo.
- A notification with a long order number now shows the job's name and the arrow under it.
- Member card blocks screenshots and shows uses left on a paused perk. Express says when a shop cannot take a file type.
- Product prices in a category are no longer cut off, and My orgs leads with your member card.
- Header icons and the chat search button are round again when pressed or outlined.
- Buttons now look and respond the same on every screen, and long labels fit at large text sizes.
- Going Home from checkout no longer reopens the screens you just left when you press Back.
- Tapping a notification about the order you already have open no longer opens it twice.
- The receipt you attach now opens smoothly and no longer sits under the status bar.
- Express: removing a file now offers Undo, and a file type that cannot be printed is refused at once.
- Docs now opens like every other screen: it slides in, and Back or a swipe returns to Home.
- Express: "This phone" stands out until a file is added, and Preview says when pages could not be prepared.
- Pull down on Orders or Alerts to refresh the list.
- "How soon do you need it?" now opens with a picture of the two choices, Now and Later.
- Your member card code is larger, so it scans from further away.

## 1.0.1108 (Fix)

- Home no longer has a big gap above Shop by category. Empty Checkout shows a day or night scene to match your theme.

## 1.0.1084 (Fix)

- Orders show when your refund was sent, and Express tells you when you can pay.

## 1.0.1071 (Fix)

- On Android, you no longer lose files or receipts if your phone closes GRIDGO while you pick them.
- New passwords need at least 8 characters, one capital letter and one symbol. Your current password still works.

## 1.0.1059 (Fix)

- GRIDGO ignores extra taps on Send report while your report is being sent.

## 1.0.1051 (Fix)

- Older vouchers now say Founding User. Quest celebrations wait for confirmed rewards and new friends.
- Express Preview now shows the paper you chose for A3 documents, including files with mixed page sizes.
- If an Express shop’s price takes longer than usual, you can try again directly on the map.

## 1.0.1042 (Fix)

- Docs and Express now show when your prints should be ready, even for afternoon pickup or delivery.
- Home no longer leaves a blank space above Shop by category when there are no featured prints or notices.

## 1.0.1030 (Fix)

- If a shop says yes to your knock but the order is cancelled or your time to pay runs out, the card drops that request.
- The app no longer stays stuck on "Cannot reach GRIDGO" after a network drop until you restart it.

## 1.0.1020 (New feature)

- Founding User is now an 8-bit game: Xeno's GRIDGO shop on a Davao street grows with each step.
- A closed shop on the Express map can be knocked: ask it to take your job, and see its answer on the card.
- Invite a friend now shares your GRIDGO link, and sign-up has an optional Invite code field.
- On the Express map, tap a shop to see its photos and a review, then open its services, work and reviews.
- New accounts can enter a friend's invite code at sign-up, and the code from an invite link is filled in.

## 1.0.991 (Improvement)

- Product photos load much faster, using smaller copies until you zoom in.

## 1.0.986 (Improvement)

- Express Documents now asks whether to print A3 files on A3 or shrink to A4, with prices on both buttons.
- Documents open the same page from every entry, and Express Preview shows real page thumbnails in one layout.
- Sample photos load faster and stay on your phone, so screens you have seen before no longer download them again.

## 1.0.974 (Fix)

- Cancelling a print after adding it now takes it out of your order, so it no longer stays in your basket.

## 1.0.964 (Fix)

- Cancel from an Express price check, show the updated price on the map pin, and keep Express ready times in step.

## 1.0.958 (New feature)

- Express orders can now carry your Canva, Google Drive, Dropbox or WeTransfer link along with your files.
- Closed shops on the Express map can now show their price and next opening time, plus a Verified shop explainer.

## 1.0.947 (New feature)

- Founding Tester is now called Founding User across the app.
- Join an organization by scanning its QR with the camera, right on the Join screen.

## 1.0.931 (Fix)

- On the Express map, a shop card now shows the GRIDGO service fee inside its total, so the total adds up.
- A shop that ran out of time no longer reads as a "no", and the delivery pin stops asking once it is on its way.

## 1.0.920 (Fix)

- Fixed Express map pin overlap, shop card prices, travel distances, closed-hours messages, and the service fee label.

## 1.0.913 (New feature)

- The app no longer loses its connection to GRIDGO until you restart it after a sign-in refresh gets stuck.
- Plans now warn when your file is a different size from the plan size, the same way Documents does.
- On the Express map, a shop under the delivery minimum now says so, with Pick up or add pages.
- On the Express map, a shop under the delivery minimum says so in the list and after you send, not Closed.

## 1.0.898 (Fix)

- A shop change waits while GRIDGO checks your payment, and Deliver after hours says when delivery opens.

## 1.0.889 (New feature)

- When a shop lowers its price before you pay, you see the new total in chat, on Pay and on your order.
- An Express order the shop cancels now shows it and lets you choose a refund or a new shop.
- Documents ask how soon you need them, and "Order the regular way" now starts a regular order.
- Shops in the same spot on the map are now one pin with the count and lowest price; tap it to see each shop.

## 1.0.874 (Fix)

- Home puts a timed Express payment or a delivery on its way first, and Express pick-ups read as pick-ups.
- Checkout no longer shows a wrong service fee rate, and the Express map lists nearby printers under the map.
- If GRIDGO cannot confirm your Express payment, the order now shows why and lets you send a new receipt.

## 1.0.837 (Fix)

- If your phone closes GRIDGO while you add an Express payment receipt, Home now offers to take you back to pay.

## 1.0.826 (Fix)

- "Who prints it?" now says it is looking for printers, with a moving ring on the map, instead of showing 0 printers.

## 1.0.817 (Improvement)

- Express now finds printers near where you are. It asks for your location once, and uses your saved place if you say no.

## 1.0.807 (New feature)

- A shop on the Express map with no price yet can show Ask this shop: ask it, then agree to its price before you pay.

## 1.0.781 (Improvement)

- Orders open sooner, and Express starts preparing your pages as soon as your files finish uploading.

## 1.0.772 (Fix)

- Express shows the printers for your print right away, with "Finding price…" until your pages are ready.

## 1.0.751 (New feature)

- A shop can now offer a new Express price in the chat. Agree to pay it, or send your order on at your price.

## 1.0.742 (Improvement)

- Clearer Home, Orders, Express and Account screens: honest waits, one promise per product, and fewer dead ends.

## 1.0.733 (Improvement)

- Artwork uploads now accept files up to 100 MB and tell you right away if a file is too large.
- Plans in Express now let you choose Auto, Portrait or Landscape, the same as Documents.

## 1.0.727 (New feature)

- Whiteprint and Digital Blueprint print in minutes: tap the card or enlarge its sample, then add your plan.
- Big artwork uploads keep going on a slow line, and a file that is too big says its size and the limit.

## 1.0.721 (Fix)

- No more "Day 1 of 14" card or daily tester reminders, and iPhone notifications now finish setting up.

## 1.0.715 (Fix)

- A slow checkout now opens your placed order. Uploads say when GRIDGO is checking and keep your file to retry.
- Express map: every shop that can print shows, others are greyed with why, and long-press moves your spot.

## 1.0.702 (New feature)

- Join your org in Account > My orgs. Members of partner orgs get money off at checkout.
- Partner organizations can invite, approve and renew members, and see their results, from Account.
- Express: send first, the shop accepts in a minute, then pay by cash at pickup or QR. No charge if no shop takes it.
- Express shows every printer on one map with your total, plus filters, sorting and a shop card to send your order.
- Track every step of your print, tap "I'm on my way" when it is ready, and show your pickup PIN at the counter.
- Express Preview fits one screen: colour by page (Auto, All B&W or Choose), orientation, Plans and a full-screen viewer.
- Message the shop about your Express order right after you send it, and see the extras it adds in your total.
- Rate the shop right after pickup, and tap a shop's stars on the map to see its ratings before you send.
- Docs on Home now opens every document product, with Express Documents first; the yellow card goes straight to Express.
- Shops that earned last month's Top Shop award show a TOP SHOP badge with the month on their card on the Express map.
- The Express viewer shows every page as it will print, and your rating shows the shop's name and logo.

## 1.0.678 (New feature)

- Express: see the print shops on a map when choosing who prints, and tap one to pick it.

## 1.0.672 (Fix)

- Buttons and rows dim when you tap them again, and small close buttons are back to full size.

## 1.0.666 (Fix)

- Express no longer opens a ₱0.00 payment with an empty QR when no shop is open, and says what to do instead.

## 1.0.659 (New feature)

- Home printers show a house, their level and only the barangay; a home pickup's street appears once you've paid.

## 1.0.655 (New feature)

- Print with your group: invite friends, each adds their own files, and the host pays once for one delivery.

## 1.0.648 (New feature)

- Express now asks who prints it: let GRIDGO pick within your fare, or choose a printer. A3 is priced by each shop.

## 1.0.643 (New feature)

- Express documents: add files, check each page, pick a nearby shop and pay, then collect with a six-digit code.
- Print documents faster: a new Express tile on Home, plus a short How to order guide you can replay from Account.

## 1.0.632 (Fix)

- Location lookups stop if they take too long, keep your dragged pin in place, and announce errors with a retry.

## 1.0.626 (Improvement)

- Drag the drop-off pin onto your door, and search finds more of Davao with clearer results.

## 1.0.619 (Improvement)

- Featured prints is now a swipeable row of tall cards showing every featured product, with name and price below.

## 1.0.614 (Improvement)

- Partner cards on Home show the whole logo and can carry their own picture, with the full cover in the details.

## 1.0.608 (Fix)

- Home cards now fit larger text without clipping, show partner card colours, and line up Featured prints evenly.

## 1.0.601 (Improvement)

- Partner cards on Home now show what their offer is, like "Plan your commute", under the name.
- Play Store and TestFlight update notices now wait until the update is available.

## 1.0.590 (New feature)

- Android: help us launch GRIDGO on Google Play by becoming a tester, in four short steps from Home.

## 1.0.585 (New feature)

- Home now shows partner offers beside Reorder. Swipe to browse, or tap one to learn more.

## 1.0.576 (Improvement)

- Google Play installs can now offer an update in the app, with a restart when you are ready.

## 1.0.570 (New feature)

- Reorder now opens the current order flow with your past job filled in, instead of the old request form.
- The receipt after checkout prints at a readable pace, and the panel under it no longer covers it.
- Google Play testers see a daily check-in on Home, with a 7 PM reminder.
- Tester reminders stop for good once you leave the tester program, even if you tap Check in.

## 1.0.552 (New feature)

- The date screen now shows the last order time to get your print today, and says when same-day orders have closed.

## 1.0.546 (Improvement)

- When your connection drops, the app shows a simple message instead of technical details.
- The Artwork step now says where a file comes from: your phone, or My files on GRIDGO.

## 1.0.536 (Improvement)

- Light and dark mode now switch instantly with no flash, and the switch sits in every tab header where the chat icon was.
- Missing print details now light up in red with a short note, and the sheet jumps to the first one.

## 1.0.524 (Improvement)

- Reorder opens your past print straight away, and replacing a draft with a reorder now works.
- Switching between light and dark now fades smoothly, and the switch slides to the side you tap.
- Home names its category row, and the + menu now has an even grid of four and a big Close button.

## 1.0.510 (Fix)

- Featured prints on Home stay still and no longer reload. The + sits in the middle, and Organizations is in Account.

## 1.0.503 (New feature)

- A new one-screen Home with a light/dark switch, a quick-actions "+" and your Founding Tester progress.
- Home fits on one screen again, with the Featured prints cards shrinking to make room on smaller phones.
- When your order moves to another shop, you see its price first: money back if cheaper, GRIDGO cover if dearer.
- Items from one shop on different dates now arrive together by the earliest date, or tick Deliver separately.
- At delivery, read your code out to the rider. They type it in and GRIDGO checks it.
- Request a quote for custom signage and 3D printing, then choose from up to three options.
- Order one paid sample first, approve it, then order the full batch at a price held for you.

## 1.0.491 (Improvement)

- Clearer order steps, one price everywhere, and simpler artwork, payment and delivery-check screens.
- More products show as ready to order, and checkout says again why Multi-drop is not offered yet.

## 1.0.477 (New feature)

- The sound when your receipt prints after you order is now a short, soft ping.
- Tick "Save to My files" on your artwork to keep it, then reuse it on a new order or delete it from Account.

## 1.0.469 (Fix)

- Adding a profile photo now works on Android, and saving a one-word name no longer keeps your old surname.
- The app no longer sends you back to sign in after picking a file, switching apps or a brief connection drop.
- Setting a password now asks for 15 characters on the field, so sign-up no longer refuses it at the end.
- The artwork step no longer closes the app right after you add an item to your order.

## 1.0.457 (New feature)

- After the survey, share a story picture of your delivered order, or send your invite link to a friend.
- If a step of a new order fails to load, the app offers Try again and keeps your choices instead of closing.

## 1.0.447 (New feature)

- Claim a launch discount after you sign in, and invite a friend from Vouchers.

## 1.0.436 (New feature)

- Deleting your account on iPhone now also disconnects Sign in with Apple from GRIDGO.

## 1.0.429 (New feature)

- On a one-shop order, "Add more from this shop" now lists what that shop can still print for your date.
- A product card at checkout no longer shows a sliver of red at its corner before you swipe to remove it.
- See your delivery acknowledgement receipt on a delivered order, and download it as a PDF.

## 1.0.423 (New feature)

- Invite a friend with your link. When they finish all five Founding Tester steps, you can each get a voucher.
- Early clients can now follow five first-order steps to earn the Founding Tester label and a voucher.

## 1.0.411 (New feature)

- Early clients can now finish three first-order missions to earn the Founding Tester label and a ₱15 voucher.

## 1.0.408 (New feature)

- Home now shows Featured prints to every client, and only your two latest finished jobs.
- You can add up to three screenshots when you report a problem, so Operations sees what you saw.
- The date calendar now marks Tight, Secured and Rush days, skips closed days, and shows same-day ready times.

## 1.0.401 (New feature)

- The artwork step now reminds you what GRIDGO cannot print, with a link to the policy.

## 1.0.396 (Fix)

- The order survey no longer says you already got a voucher when the survey simply has none.

## 1.0.391 (New feature)

- Cancelling an order now shows exactly how much comes back before you confirm, and problem reports include your photos.
- You can now delete a saved address. Orders you already placed keep the address they were placed with.

## 1.0.384 (New feature)

- Message the print shop about your order through GRIDGO. Names stay private and contact details are hidden.
- Approve each order before it is placed: one tap, or your signature for custom merchandise, kept on the order.

## 1.0.374 (Fix)

- The first-time tips can no longer leave the screen dimmed with no tip on it; Back now closes them.
- When your rider hangs up, the call now says the rider ended it and for how long, not "Connection lost".

## 1.0.367 (Fix)

- Swiping a basket item or an update now follows your finger smoothly, and Remove always asks first.

## 1.0.363 (Fix)

- The opening now plays in time with its sound and fades softly into the app.

## 1.0.358 (Fix)

- On iPhone, notifications only list app updates you can install there, and sheets reach the bottom edge.

## 1.0.353 (New feature)

- Plans and documents priced by colour now show each page's colour and price, plus copies or sets with total sheets.

## 1.0.346 (Fix)

- Update notices on Google Play and TestFlight now arrive once the store has the new version, and open the store.
- A single voucher now shows as a ticket-sized card, and the iPhone tab bar no longer crowds the list above it.

## 1.0.337 (New feature)

- Hardbound books: choose how the cover is made and fill in the spine, with a preview as you type.

## 1.0.318 (New feature)

- Vouchers: see yours in Account with a live countdown, add a code, and have one come off your order at checkout.
- Read GRIDGO's terms in Account, agree when they change, and ask to see, correct or delete your data.
- Follow your delivery on a big live map with the rider's steps, from pick-up to your door.
- Messages from your rider and GRIDGO now ring your phone, and tapping one opens that conversation.
- After an order arrives, a short optional survey earns a ₱15 voucher, with a code you can copy.
- A delivered order opens on a live countdown to report a problem, your rating and Get help. The rest is in View details.
- Ordering after hours shows when GRIDGO checks your artwork, and greyed-out dates now tell you why.
- The + button and a voucher's Use now open the product categories when your order is empty, not an empty checkout.
- A new account's Home now shows Featured Prints, products picked by GRIDGO, with a shorter welcome line.
- The artwork step lists the file types each product takes and explains how to save a Word file as a PDF.
- A bell on every screen shows unread updates and chimes when an order moves. Mute it in Settings.
- Your receipt now prints out with a short sound. Turn app sounds off in Settings; silent mode keeps it quiet.
- PDF artwork now shows its first page in the visual proof, and a preview that fails says why with a Retry.
- When printing finishes, confirm you will be at your delivery pin, or move it once with the price difference shown.
- Add special instructions to each item, and approve or decline a shop's change, paying any extra by QR.
- "Add more from this shop" at checkout now lists what that shop can still make for your date.
- Attach up to 10 files and design links to one item, each with an optional label like Front or Logo PDF.
- See whether a shop is open now or when it opens, and spot jobs that finished printing early.
- The order survey asks three optional price questions, and the app asks once what stopped an unfinished order.
- Artwork shows how to prepare your file, its colours and sharpness at your size, and warnings you can accept.
- Plans and documents can be set to fit the paper or print at actual size, with a preview and a cut-off warning.
- Name exact brand colours as Pantone, CMYK or hex, and see the colours GRIDGO reads from your file.

## 1.0.276 (New feature)

- Document printing now takes Word files, and you can type the page count when a file does not say.

## 1.0.273 (New feature)

- You can now send your rider a photo, like your gate or landmark, in your delivery messages.
- An image that does not match your print size now shows a note with both sizes before checkout.
- Document printing reads the page count from your file and lets you choose which pages to print.

## 1.0.267 (New feature)

- See a photo of your packed order in its updates before it leaves the print shop.
- Follow your delivery progress while your rider is on the way. Their location appears as they get closer.
- Message your rider during a delivery. Your phone number stays private, and messages go a day after delivery.
- Listing photos show small thumbnails again: tap one to jump, and use them or next and previous in full screen.
- Delete account now lives under Danger zone in Your details and asks for your password or an emailed code first.
- Your details now says your mobile number stays private: riders and shops do not see it.

## 1.0.252 (New feature)

- Delivery and pick-up choices now reflect current availability. Existing pick-up orders stay ready to collect.
- Confirm or change your drop-off pin when your rider is on the way.
- Request account deletion from Account and read the Privacy Policy from Account or sign-up.

## 1.0.245 (New feature)

- The artwork step no longer asks you to add something else first. Add more products at checkout.
- Swipe through a listing's sample photos, with dots to show where you are, and open any of them full screen.

## 1.0.237 (New feature)

- Get a notification when a new app version is ready. Tap it to download the update.
- Listings and matches now say production time in working days, matching the ready date.

## 1.0.229 (New feature)

- Order history stays open even when an update has missing details.
- A sent-back account application reopens with everything you sent, so you only replace what Operations asked for.
- Each item in one order can now have its own date. Checkout groups items by shop and date, each with its delivery fee.

## 1.0.221 (New feature)

- The app no longer keeps checking your sign-in in the background, saving battery and data.
- If your shop cannot take an order or asks for more time, choose a new shop, a new date or a full refund.
- Choose delivery or pick-up before GRIDGO finds your printer, and fix a private design link before you pay.
- One order can now hold products from several shops, grouped as Shop A and Shop B, with one payment and one receipt.
- Organizations can apply with their documents, then get a discount, spend statements and an Organizations tab.
- Pick-up orders show a QR and code to claim at the hub, and deliveries show a code to match with your rider.
- The reference number is read from your payment screenshot and filled in correctly again.
- Cancelled jobs now read as cancelled on Home and Orders, without a ready date, and no longer hide live jobs.

## 1.0.209 (New feature)

- Busy and peak seasons are shaded on the date picker, and Home gives you a heads-up weeks before one starts.
- Delete your own artwork from a completed job. GRIDGO also deletes artwork 30 days after a job is completed.

## 1.0.201 (Improvement)

- New accounts now see what GRIDGO does before being asked for anything, and set their matching priorities at the end.

## 1.0.197 (New feature)

- Listings now show how far away they are as a zone, plus shop ratings, and warn before an out-of-zone pick.
- Matching now shows a Top Pick and why it was chosen, other listings for your date, and a quick priority check per job.

## 1.0.191 (Fix)

- Closing and reopening the app no longer empties your basket.

## 1.0.188 (New feature)

- Type in the Home search bar to see matching prints drop down under it, then tap one to start your order.

## 1.0.185 (New feature)

- Settings now has a What's new page: every version's notes, newest first, marked New feature, Improvement or Fix.

## 1.0.178 (Fix)

- Adding something from a different print shop now explains why and lets you check out first or start a new order.

## 1.0.174 (Improvement)

- Orders open on their latest progress. Tap it for the full history with photos; details fold away until needed.

## 1.0.171 (Fix)

- Typing in the Operations chat keeps the newest messages and your message in view above the keyboard.

## 1.0.166 (Fix)

- Changing what GRIDGO matches on now saves reliably, says Saved or Not saved, and lets you try again.

## 1.0.163 (New feature)

- Your order now shows the print shop's progress photos, or says it is waiting for one, and its history reads plainly.

## 1.0.158 (New feature)

- Ask for a refund on an order and follow it until the money is sent to your own GCash, Maya or bank QR.

## 1.0.154 (New feature)

- New to GRIDGO? A short guided tour now walks your first order from Home to checkout. Replay it from Account.

## 1.0.147 (Improvement)

- After you place an order, your order summary now prints out on screen, with a thank-you and a link to your order.

## 1.0.143 (New feature)

- Paste a Canva or other design link on the artwork step, and GRIDGO checks that anyone with it can open it.

## 1.0.138 (Fix)

- Sample photos no longer go blank after the app sits in the background; they reload by themselves.

## 1.0.134 (Improvement)

- If your account is suspended or removed, the app now tells you why and lets you sign out.

## 1.0.128 (New feature)

- The update prompt now comes back each time you open the app, until you install the new version.
- App updates now show at the top of Notifications, with an Update now button.
- The update prompt now lists what's new in each version.
