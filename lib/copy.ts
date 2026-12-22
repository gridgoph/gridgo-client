/**
 * User-facing copy helpers.
 *
 * No API state string, snake_case id, or internal enum reaches the screen.
 * Errors explain what happened and how to recover — never apologise alone.
 */

import { cashErrorMessage } from "@/lib/cash";
import { ApiError } from "@/lib/api";
import { safeErrorText } from "@/lib/connectionError";
import { coverSpineErrorMessage } from "@/lib/coverSpine";
import { PASSWORD_RULE } from "@/lib/signup";

/**
 * Where an order stands on money, in plain language.
 *
 * There is no companion "payment method" label any more: the platform takes
 * one method, so naming it on every order said nothing the client could act on.
 *
 * `paidInFull` is `paysInFull(order)` from `lib/payment.ts`: on that plan the
 * one up-front payment is the whole total, so it is never called a downpayment.
 */
export function paymentStatusLabel(status: string | null | undefined, paidInFull = false): string {
  switch (status) {
    case "unpaid":
      return "Nothing paid yet";
    case "downpayment_pending":
    case "initial_payment_pending":
      return paidInFull ? "Payment being checked" : "Downpayment being checked";
    case "downpayment_confirmed":
    case "initial_payment_confirmed":
      return paidInFull ? "Paid in full" : "Downpayment confirmed";
    case "paid":
      return "Paid in full";
    // Migrated orders that cleared under the single-authorization model.
    case "authorized":
      return "Downpayment confirmed";
    case "final_online_pending":
      return "Balance being checked";
    // Paid to the rider or at the shop's counter, so it names neither.
    case "cash_due":
      return "Cash not paid yet";
    // A missed cash delivery. It stays so until Operations confirms the repayment.
    case "cash_debt":
      return "Online repayment required";
    case "cancelled_unpaid":
      return "Nothing to pay";
    default:
      return status ? "Payment update" : "Nothing paid yet";
  }
}

/** One installment's own state, for the row that names it. */
export function installmentStatusLabel(status: string | null | undefined): string {
  switch (status) {
    case "pending_confirmation":
      return "Being checked";
    case "confirmed":
      return "Confirmed";
    case "legacy_confirmed":
      return "Confirmed";
    // The balance on an order paid in full up front.
    case "not_required":
      return "Not needed";
    default:
      return "Not paid yet";
  }
}

/** Platform roles, named as a person would name the app they belong to. */
const ROLE_APP_LABELS: Record<string, string> = {
  client: "GRIDGO Client",
  supplier: "GRIDGO Supplier",
  rider: "GRIDGO Rider",
  ops_admin: "GRIDGO Operations",
  super_admin: "GRIDGO Operations",
};

/**
 * Which GRIDGO app an account belongs to.
 *
 * A rejected sign-in must never print the role as the platform stores it —
 * "ops_admin" is an internal value, and a client reading it learns nothing.
 */
export function roleAppLabel(role: string | null | undefined): string {
  if (!role) return "another GRIDGO app";
  return ROLE_APP_LABELS[role] ?? "another GRIDGO app";
}

/**
 * Client login refused an identity that is not a client.
 * Never name the other app — that would confirm who this email belongs to.
 */
export const clientEmailUnavailableMessage =
  "This sign-in can’t be used in this app. Open the GRIDGO app you registered with.";

/**
 * Timeline actor: who did this, in roles the client understands.
 * Never surfaces raw user ids.
 */
export function actorLabel(by: unknown): string {
  if (typeof by !== "string" || !by) return "Unknown";
  if (by === "system") return "System";
  if (by === "user_client" || by.endsWith("_client")) return "You";
  if (by === "user_supplier" || by.includes("supplier")) return "Supplier";
  if (by === "user_rider" || by.includes("rider")) return "Rider";
  if (by === "user_ops" || by.includes("ops")) return "Operations";
  if (by === "user_admin" || by.includes("admin")) return "Operations";
  if (by.startsWith("user_")) return "Team member";
  return "Team member";
}

/** A saved places read that failed; `userFacingError` names a connection problem first. */
export const SAVED_PLACES_READ_ERROR = "GRIDGO could not read your saved places. Try again in a moment.";

/**
 * Map network / API failures to recovery-oriented plain language.
 * Never leak error codes like `transition_not_allowed` to the UI.
 */
export function userFacingError(error: unknown, fallback: string): string {
  if (error instanceof ApiError) {
    const code =
      typeof error.body === "object" && error.body && "error" in error.body
        ? String((error.body as { error: string }).error)
        : error.message;

    const cashMessage = cashErrorMessage(code);
    if (cashMessage) return cashMessage;

    // A hardbound book's cover and spine: said for the field GRIDGO named.
    const coverSpine = coverSpineErrorMessage(error.body);
    if (coverSpine) return coverSpine;

    switch (code) {
      case "express_file_replacement_full_refund_required":
        return "GRIDGO started this refund because the shop couldn't take your new file, so it can't be withdrawn.";
      // A started payment holds the price, so the file cannot change under it (gridgo-api#570).
      case "express_payment_in_progress":
        return "Payment for this order has started, so the file can't change now. Finish paying, or message GRIDGO for help.";
      // ---- a quoted job's basket (gridgo-api#226) ----
      case "quote_line_locked":
        return "A quoted job keeps the product and quantity it was priced for. Cancel the quote and request a new one to change them.";
      case "quote_expired":
        return "This quote has expired. Ask GRIDGO to renew it in chat, or request a new quote.";
      case "quote_not_accepted":
        return "Choose this quote's option first, from My quotes.";
      // ---- Sample First (gridgo-api#222) ----
      case "sample_cart_exclusive":
        return "A sample, or a batch made from one, is checked out on its own. Finish or empty this order first.";
      case "sample_unavailable":
        return "This shop no longer offers a sample of this product. You can still order the full batch.";
      case "sample_speed_fixed":
        return "A sample is made at the shop's standard speed. The speed you choose is kept for your batch.";
      case "sample_batch_specs_locked":
        return "Your batch keeps the specs of the sample you approved. Only the quantity, drop-off and date can change. To change anything else, reject the sample and order a new one.";
      case "sample_hold_expired":
        return "The held price ended. Check the latest price before ordering.";
      case "sample_batch_not_approved":
        return "Approve the sample before you order its batch.";
      case "sample_shop_changed":
        return "Another shop made your sample. Check the latest price before ordering.";
      case "sample_batch_ordered":
        return "This batch has already been ordered. Open it from Orders.";
      case "sample_batch_not_resampleable":
        return "This sample cannot be replaced. Open My samples to see where it stands.";
      case "sample_batch_already_resampled":
        return "You already ordered a new sample for this batch.";
      case "sample_not_delivered":
        return "You can decide once the sample has reached you.";
      case "sample_batch_decided":
        return "This sample has already been decided. It has been refreshed.";
      case "sample_batch_not_found":
        return "This sample was not found. Open My samples and pick it again.";
      case "invalid_approval_file":
        return "Add a photo of the sample you received, then approve it.";
      case "catalog_item_stale":
        return "This product is no longer listed by that shop, so the batch cannot be ordered.";
      case "hub_pickup_disabled":
        return "Hub pick-up is currently unavailable for new orders. Choose delivery, or start a new print job to change a locked pick-up choice.";
      case "invalid_credentials":
        return "Wrong email or password. Check both and try again.";
      case "unauthorized":
        return "GRIDGO could not confirm your sign-in just now. Try again in a moment.";
      case "forbidden":
        return "You do not have permission for that action.";
      case "order_not_found":
        return "That order was not found. Open Orders and pick it again.";
      case "address_not_found":
        return "That address is no longer saved. Your list has been refreshed.";
      case "dropoff_confirmation_answered":
        return "This drop-off was already answered. Refresh the order to see the saved destination.";
      case "dropoff_confirmation_unavailable":
        return "This order is no longer waiting for a drop-off confirmation. Refresh for its latest progress.";
      case "invalid_dropoff_point":
        return "Choose a pin and enter a street and landmark of up to 240 characters.";
      // ---- the delivery pin and its one change (report 6C8DE953) ----
      case "delivery_pin_locked":
        return "A rider has been assigned, so this pin can no longer change. Pull down to see the pin your rider has.";
      case "delivery_pin_stale":
        return "This pin was updated a moment ago. It has been reloaded — check it and try again.";
      case "delivery_pin_change_used":
        return "You have already used your one pin change.";
      case "delivery_pin_payment_pending":
        return "Operations is still checking the payment for your new pin. Wait for their answer first.";
      case "delivery_pin_fee_changed":
        return "The delivery price for this pin changed. Check the new difference and save again.";
      case "delivery_pin_warning_required":
        return "Tick the box to confirm this is your one pin change.";
      case "delivery_pin_money_reconciliation_required":
        return "GRIDGO has to check this order's payments before its delivery price can change. Keep your current pin, or message GRIDGO.";
      case "delivery_pin_payment_unavailable":
        return "This pin is not waiting for a payment any more. Pull down to refresh.";
      case "delivery_pin_idempotency_conflict":
        return "That clashed with an earlier attempt. Try again.";
      case "invalid_delivery_pin_request":
        return "Keep the notes to 500 characters and the receiver's name to 120.";
      // ---- special instructions and the shop's change requests (report F9FCD485) ----
      case "invalid_special_instructions":
        return "Keep special instructions to 300 characters.";
      case "change_request_stale":
        return "This change request was updated a moment ago. It has been reloaded — read it again before you answer.";
      case "change_request_not_pending":
        return "This change request is not waiting for your answer any more. Pull down to see where it stands.";
      case "change_request_window_closed":
        return "Printing has finished, so this change can no longer be approved or paid for. Your order stays as you placed it.";
      case "change_request_supplier_changed":
        return "Another shop now has this job, so this change no longer applies. Your order stays as you placed it.";
      case "change_payment_unavailable":
        return "This change is not waiting for a payment any more. Pull down to refresh.";
      case "change_payment_pending":
        return "Operations is still checking the payment for your change. Wait for their answer first.";
      case "change_request_idempotency_conflict":
        return "That clashed with an earlier attempt. Try again.";
      case "transition_not_allowed":
      case "invalid_state":
        return "This order is not ready for that action yet. Pull to refresh, or check the timeline.";
      // ---- payment: by QR, in full or (older orders) in two halves ----
      case "payment_route_retired":
        return "This order takes payment by QR now. Pull it down to refresh, then pay the amount it asks for.";
      case "balance_not_required":
        return "This order was paid in full up front, so there is no balance to pay. Pull it down to refresh.";
      case "payment_method_not_allowed":
        return "GRIDGO takes payment by QR only — GCash, Maya or a bank e-wallet. There is no cash on delivery.";
      // ---- handover: hub claim and delivery codes (gridgo-api#124/#125) ----
      case "handover_not_ready":
        return "This order is not waiting for a handover right now. Pull it down to see where it got to.";
      case "redelivery_not_available":
        return "Redelivery opens after three missed hub days, while your order is still at the hub. Pull it down to refresh.";
      case "redelivery_cost_acceptance_required":
        return "Redelivery is at your own cost. Confirm that to send the request.";
      // ---- artwork: design links ----
      case "artwork_link_rate_limited":
        return "That is a lot of link checks in one minute. Wait a moment, then check again.";
      case "invalid_artwork_link":
      case "invalid_artwork_links":
        return "That link is not one GRIDGO can keep. Copy the https:// link again from the Share menu.";
      case "unsafe_artwork_url":
        return "That link points somewhere private. Use the public sharing link instead.";
      case "artwork_link_unresolved":
        return "That short link did not lead to a design. Open the design and copy its full address.";
      case "artwork_link_format_not_accepted":
        return "This shop does not take that kind of link. Paste a different one, or upload the file.";
      // ---- artwork: several files and links on one item (gridgo-api#243) ----
      case "artwork_attachment_limit_exceeded":
        return "An item can have 10 files and design links at most. Remove one, then add this again.";
      case "invalid_artwork_attachments":
        return "GRIDGO could not keep that list of files and links. Check each label is one short line, then try again.";
      case "artwork_file_format_not_accepted":
        return "GRIDGO read this file as a type this item does not take. Export it as one of the accepted types and upload it again.";
      // ---- basket: the shop's minimum run ----
      case "below_minimum_quantity": {
        const minimum =
          typeof error.body === "object" && error.body && "minimumOrderQuantity" in error.body
            ? Number((error.body as { minimumOrderQuantity: unknown }).minimumOrderQuantity)
            : NaN;
        return Number.isInteger(minimum) && minimum > 0
          ? `This shop takes orders of ${minimum} and up. Change the quantity and try again.`
          : "This shop takes a minimum quantity. Change the quantity and try again.";
      }
      // ---- basket: several shops and dates, one payment (gridgo-api#117, gridgo-client#189) ----
      case "basket_deadline_required":
        return "Your order goes out in more than one part, so every item needs a date. Choose one for any item with no set date and try again.";
      case "basket_deadline_mismatch":
        return "GRIDGO looked again with this item's date — pick from the new answer.";
      case "shop_unavailable":
        return "A shop in your order is closed for now and is not taking new orders. Remove its items, then place your order.";
      case "deadline_not_met":
        return "A shop in your order can no longer make one of your dates. Choose a later date for that item, or remove it.";
      case "cart_group_not_found":
        return "That shop group is no longer in your order. Add this as a new product instead.";
      case "invalid_delivery_split":
        return "GRIDGO could not change how this shop delivers. Reopen your order and try again.";
      case "basket_payment_required":
        return "This order is paid as one payment for every shop in it. Open the order and send the payment from there.";
      // ---- basket: the press's widest print ----
      case "printer_cap_exceeded": {
        const cap =
          typeof error.body === "object" && error.body && "printerMaxWidthFeet" in error.body
            ? Number((error.body as { printerMaxWidthFeet: unknown }).printerMaxWidthFeet)
            : NaN;
        return Number.isInteger(cap) && cap > 0
          ? `This printer prints up to ${cap} ft wide. Make it ${cap} ft wide or less and try again.`
          : "This is wider than this printer prints. Make it narrower and try again.";
      }
      // ---- basket: how the file sits on the paper (gridgo-api docs/PRINT_LAYOUT_API.md) ----
      case "print_layout_required":
        return "Choose how your file sits on the paper first: fit to paper, or actual size.";
      case "print_layout_not_supported":
        return "This shop no longer prints that layout. Choose one of the layouts it offers.";
      case "invalid_print_layout":
        return "Choose one of the layouts this product offers.";
      case "assignment_notification_required":
        return "This job has no final price yet, so there is nothing to pay. You get a notification the moment a supplier accepts it.";
      case "payment_already_submitted":
        return "A reference for this payment is already with Operations. Pull the order down to see whether it has been confirmed.";
      // Sending the same one again can never work, so each says what to change instead.
      case "payment_proof_already_used":
        return "That receipt was already used on another order. Attach the receipt for this payment.";
      case "payment_reference_already_used":
        return "That reference was already used on another order. Check the reference number on your receipt.";
      case "payment_not_pending":
        return "There is no payment waiting to be checked on this job. Pull the order down to see where it got to.";
      case "payment_reference_required":
        return "Enter the reference number from your payment receipt. Operations finds your transfer by it.";
      case "downpayment_not_confirmed":
        return "The balance opens once Operations confirms your downpayment. You get a notification when that happens.";
      case "downpayment_not_available":
        return "Payment is not open on this job yet. Pull it down to see what it is waiting on.";
      case "tester_client_required":
        return "Invites are not open on this account. Message GRIDGO if you think that is a mistake.";
      case "issue_already_open":
        return "You already have a report open on this job. Operations is reviewing it — add anything else to that one rather than opening a second.";
      case "issue_window_not_open":
        return "This job is not waiting on your confirmation right now. Pull it down to see where it got to.";
      case "issue_open":
        return "You have a problem reported on this job, so it cannot be closed as fine. Operations closes it once that report is settled.";
      case "issue_window_closed":
        return "This job has been signed off, so the issue window is closed. Message Operations if something is still wrong with it.";
      case "invalid_issue":
        return "Describe what is wrong before sending the report — Operations acts on your words alone.";
      case "invalid_problem_type":
        return "Choose what kind of problem it is, then send the report again.";
      case "problem_photos_required":
        return "Add at least one photo of what is wrong, up to ten, each one only once.";
      case "invalid_problem_photo":
        return "One of the photos could not be used. Remove it, add it again, and send once every photo shows Uploaded.";
      case "reason_required":
        return "Say what needs to change. Operations reworks the artwork from this reason.";
      case "proof_decision_not_allowed":
        return "There is no proof waiting on your decision right now. Pull this order again to see where it got to.";
      case "physical_invoice_requests_disabled":
        return "GRIDGO is not taking printed-invoice requests right now.";
      case "physical_invoice_already_requested":
        return "A physical invoice has already been requested for this order.";
      case "physical_invoice_not_found":
        return "There is no physical-invoice request on this order yet.";
      case "invoice_not_found":
        return "GRIDGO has not issued a receipt for this order yet.";

      // ---- refunds (docs/REFUNDS_API.md in gridgo-api) ----
      case "refund_window_closed":
        return "The time to ask for a refund in the app has passed. Message GRIDGO support and they will take it from there.";
      case "refund_already_open":
        return "This order already has a refund request open. Pull the order down to see where it stands.";
      case "refund_payment_not_verified":
        return "Operations has not confirmed your payment yet, so there is nothing to refund. Ask again once it is confirmed.";
      case "refund_collection_reconciliation_required":
        return "Operations is still checking a payment on this order. Ask again once it is confirmed, or message GRIDGO support.";
      case "cancellation_quote_stale":
        return "Something on this order changed while you were deciding. Check the amount shown now, then confirm again.";
      case "cancellation_quote_mismatch":
        return "The amount no longer matches what you confirmed. Operations will contact you before anything is settled.";
      case "cancellation_legacy_review_required":
      case "cancellation_manual_review_required":
      case "cancellation_delivery_review_required":
        return "Operations has to work out the amount on this order by hand. Send the request and they tell you the amount before approving it.";
      case "cancellation_after_delivery":
        return "This order has reached you, so it cannot be cancelled. If something is wrong with it, report a problem on the order instead.";
      case "refund_no_available_funds":
        return "There is no confirmed payment left on this order to return, so there is nothing to refund.";
      case "refund_stale":
        return "This refund changed while the screen was open. Pull down to load the latest, then try again.";
      case "refund_idempotency_conflict":
        return "GRIDGO saw two different versions of this request. Go back, open the order again, and send it once more.";
      case "refund_state_conflict":
        return "This refund has moved on since the screen loaded. Pull down to see where it stands.";
      case "refund_destination_locked":
        return "Operations has started sending your refund, so the receiving account cannot change now. Message GRIDGO support if it is wrong.";
      case "refund_qr_ownership_required":
        return "Confirm the receiving account is your own. GRIDGO returns money only to the person who paid.";
      case "invalid_refund_file":
      case "file_already_attached":
        return "That image could not be used. Upload the QR again and send it once it shows Uploaded.";
      case "invalid_refund_provider":
        return "Choose GCash, Maya, Bank or Other wallet for the receiving QR.";
      case "invalid_refund_evidence":
        return "Attach up to ten photos, each one only once.";
      case "invalid_refund_kind":
        return "Choose whether you are cancelling the order or reporting something wrong with it.";
      case "invalid_refund_request":
        return "Check the reason and the name on the account, then send it again.";
      case "refund_fulfillment_stopped":
        return "This job is paused for your refund request, so nothing else can happen on it until Operations decides.";

      // ---- the shop could not take the order (docs/SHOP_RECOVERY_API.md) ----
      case "shop_recovery_offer_changed":
        return "GRIDGO checked the offer again while you were deciding. Look at the date and price shown now, then choose again.";
      case "shop_move_top_up_consent_required":
        return "The amount to pay has changed since the screen loaded. Look at the price shown now, then choose again.";
      case "invalid_shop_recovery_option":
        return "That shop is no longer on offer. The order below shows the shops you can choose now.";
      case "shop_move_top_up_use_recovery":
        return "Pay the rest or choose a full refund from the new-shop choice on this order.";
      case "shop_recovery_stale":
      case "shop_recovery_not_available":
        return "This choice has moved on since the screen loaded. The order below shows where it stands now.";
      case "shop_recovery_requires_operations":
        return "Operations has to settle this one. They will contact you about what happens next.";
      case "shop_recovery_full_refund_required":
        return "You chose a full refund. Operations settles everything you paid before anything else happens.";

      // ---- the shop asked for more time (docs/ORDER_RESCHEDULE_API.md) ----
      case "reschedule_expired":
        return "The 24 hours to answer have passed. Your original date stays, and Operations will contact you.";
      case "reschedule_already_answered":
      case "reschedule_stale":
      case "reschedule_not_available":
        return "This request has moved on since the screen loaded. The order below shows where it stands now.";
      case "reschedule_offer_expired":
      case "reschedule_offer_stale":
        return "That shop's offer changed or ran out. Check again for the current one.";
      case "reschedule_rematch_unavailable":
        return "There is no other shop to choose on this order right now. The order below shows what you can do.";
      case "reschedule_operations_required":
        return "Operations has to settle this one. They will contact you about what happens next.";
      case "reschedule_refund_unavailable":
        return "A refund cannot be requested from here right now. The order below shows where it stands.";

      // ---- creating an account ----
      case "email_already_registered":
        return "This email already has a GRIDGO account. Sign in with it instead, or use another address.";
      case "invalid_email":
        return "Enter a complete email address, like ana@company.com.";
      case "invalid_password":
        return PASSWORD_RULE;
      case "name_required":
        return "Enter the name this account belongs to.";
      case "phone_required":
        return "Enter a number Operations can reach you on about a job.";
      case "invalid_account_type":
        return "Choose whether this account is personal, a business, or an organization.";
      case "organization_name_required":
        return "Enter the business or organization name this account trades under.";
      case "profile_incomplete":
        return "Tell GRIDGO whether this account is personal, a business, or an organization.";
      case "invitation_required":
        return "This identity is not a GRIDGO client. Suppliers, riders, and Operations use their own app.";

      // ---- the account's own details, and the business upgrade ----
      // `src/account-profile-routes.js` writes plain sentences of its own and
      // names the field it refused, so most of these pass the server's wording
      // through rather than restating it worse. Only the two the client cannot
      // act on are replaced.
      case "invalid_account_profile":
      case "org_name_required":
      case "org_name_not_allowed":
      case "contact_name_required":
      case "contact_phone_required":
        return apiMessage(error) ?? fallback;
      case "account_version_conflict":
        return "Your account changed somewhere else while this screen was open. Load the latest, then make your change again.";
      case "expected_version_required":
        return "GRIDGO could not tell which version of your account this change was for. Load the latest and try again.";
      case "client_profile_unavailable":
      case "membership_required":
        return "This identity is not a GRIDGO client account, so its details cannot be changed here.";

      case "not_found":
        return "Nothing was found for that request. Go back and try again.";
      default:
        if (error.status >= 500) {
          return "The server had a problem. Wait a moment, then try again.";
        }
        if (error.status === 0 || error.status >= 400) {
          // Prefer fallback over raw code when we have no map entry
          if (/^[a-z0-9_]+$/i.test(code)) return fallback;
          return code ? safeErrorText(code, fallback) : fallback;
        }
        return fallback;
    }
  }

  if (error instanceof Error) {
    if (/^[a-z0-9_]+$/i.test(error.message)) return fallback;
    return safeErrorText(error.message, fallback);
  }

  return fallback;
}

/** Refund screens read the same map; the name says which codes it was written for. */
export const refundErrorMessage = userFacingError;

/**
 * The sentence the API sent, where it wrote one worth reading.
 *
 * GRIDGO's newer routes answer with real copy — "Enter a Philippine mobile
 * number, for example 0917 123 4567." — and restating that here in worse words
 * is how two sources of truth start disagreeing. Only used for codes listed
 * above: an unmapped code still falls back, so no internal string leaks.
 */
function apiMessage(error: ApiError): string | null {
  const body = error.body;
  if (typeof body !== "object" || body === null || !("message" in body)) return null;
  const message = (body as { message: unknown }).message;
  return typeof message === "string" && message.trim() ? message : null;
}
