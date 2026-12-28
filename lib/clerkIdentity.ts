import type { User } from "@/lib/api";
import {
  clerkErrorCode,
  clerkErrorMessage,
  clerkPasswordError,
  isCurrentPasswordError,
  splitFullName,
} from "@/lib/clerkAuth";
import { checkSignupField, EMPTY_SIGNUP, newPasswordProblem, PASSWORD_RULE } from "@/lib/signup";
import { canPickOnWeb, pickFileOnWeb } from "@/lib/webFilePick";

/**
 * The half of a client's account Clerk owns: the photo, the sign-in email, the
 * sign-in password, and the name behind them.
 *
 * GRIDGO owns the product profile — the number, the account type, the
 * organisation name — and that goes through `/me` in `lib/accountProfile.ts`.
 * This does not, and the boundary is not cosmetic. It is the difference
 * between what the app already knows and what it has to go and ask for:
 * `useUser()` has the person in memory the moment Clerk is loaded, while `/me`
 * is a round trip that can hang. **Your details** used to open on a skeleton
 * and wait for the second before drawing any of the first, so a client whose
 * `/me` never answered sat in front of grey bars with their own account
 * already on the phone. `clientIdentity` is the reader that stops that: it is
 * pure, it is synchronous, and it never consults the network.
 *
 * The name is the one detail both hold. Clerk's is what a person signs in as;
 * GRIDGO's is what a supplier reads on the job. They are meant to be the same
 * string, so a correction writes both — `clerkName` for the sign-in and
 * `PATCH /me` for the record — and a read prefers Clerk's, because that is the
 * copy the client just changed.
 *
 * The email change has three endings, and telling them apart is the whole job:
 *
 * - **Clerk refuses the address.** Somebody already signs in with it. There is
 *   nothing to retry and nothing to take over, so the client is told plainly.
 * - **Clerk accepts it and GRIDGO keeps its own.** GRIDGO copies Clerk's
 *   primary email onto the account unless another client's record already
 *   holds that address. That is not a failure and it is not a success — the
 *   sign-in moved and the GRIDGO email did not — so it is said out loud and
 *   sent to Operations rather than retried.
 * - **Both take it.** The ordinary ending.
 */

/* --------------------------------------------------------------------------
   Who is signed in, without asking anyone
   -------------------------------------------------------------------------- */

/**
 * The slice of Clerk's user this app reads. Narrow on purpose: it is the whole
 * contract a test has to stand up, and it keeps the screens off everything
 * else Clerk's resource carries.
 */
export type ClerkIdentityUser = {
  fullName?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  imageUrl?: string;
  hasImage?: boolean;
  primaryEmailAddress?: { emailAddress: string } | null;
};

export type ClientIdentity = {
  /** What to call this person. Empty only when neither owner has a name yet. */
  name: string;
  /** The address that signs in. Empty when Clerk has not loaded. */
  email: string;
  /** A photo to draw, or null for the monogram. */
  imageUrl: string | null;
  /** True once there is a real photo, so a control can say Change, not Add. */
  hasPhoto: boolean;
};

/**
 * Clerk first, GRIDGO second, and never a wait.
 *
 * Both arguments are optional because both are genuinely absent at different
 * moments — Clerk before it has loaded, GRIDGO before `/me` has answered — and
 * the screen has to draw something honest in either gap. What it must never do
 * is treat "not here yet" as "not known", which is what blocking on `/me` did.
 */
export function clientIdentity(
  clerk: ClerkIdentityUser | null | undefined,
  gridgo: Pick<User, "name" | "email"> | null | undefined,
): ClientIdentity {
  const clerkName = clerk?.fullName?.trim() || joinName(clerk?.firstName, clerk?.lastName);
  const clerkEmail = clerk?.primaryEmailAddress?.emailAddress?.trim() ?? "";
  // A photo is Clerk's alone. `hasImage` is what tells a real portrait from
  // the initials avatar Clerk generates and still serves through `imageUrl`,
  // which would otherwise be drawn as if the client had uploaded it.
  const hasPhoto = Boolean(clerk?.hasImage && clerk?.imageUrl);

  return {
    name: clerkName || gridgo?.name?.trim() || "",
    email: clerkEmail || gridgo?.email?.trim() || "",
    imageUrl: hasPhoto ? (clerk?.imageUrl ?? null) : null,
    hasPhoto,
  };
}

function joinName(first?: string | null, last?: string | null): string {
  return [first?.trim(), last?.trim()].filter(Boolean).join(" ");
}

/* --------------------------------------------------------------------------
   The client's photo
   -------------------------------------------------------------------------- */

/** The narrow slice of Clerk's user the portrait needs. Keeps tests honest. */
export type ClerkPortraitUser = {
  setProfileImage: (params: { file: Blob | File | string | null }) => Promise<unknown>;
  reload?: () => Promise<unknown>;
};

export type PortraitOutcome =
  | { status: "ok" }
  /** The client closed the picker. Nothing happened and nothing is said. */
  | { status: "cancelled" }
  /**
   * `photo` is there when the picture was chosen and only the save failed, so
   * Try again can send the same picture rather than reopening the library.
   * `chooseAgain` is there instead when that picture is no longer on the
   * phone, so the only way on is a fresh choice.
   */
  | { status: "failed"; message: string; photo?: PortraitAsset; chooseAgain?: true };

export type PortraitFailure = Extract<PortraitOutcome, { status: "failed" }>;

export const PORTRAIT_LIBRARY_REFUSED =
  "GRIDGO needs access to your photos to set a picture. Turn it on for this app in your phone's settings.";

/**
 * Last resort when this binary has neither the photo library nor the file
 * picker. Artwork and payment proof already ship the file picker, so a USB
 * development build that predates `expo-image-picker` can still set a picture.
 * Said plainly, because "could not save" would send them to retry a picker
 * that is not on the phone.
 */
export const PORTRAIT_NEEDS_REBUILD =
  "Changing your picture needs a rebuilt GRIDGO app on this phone. Your other details still work.";

/**
 * Never Clerk's own sentence. What reached a client on Android was
 * "Unsupported FormDataPart implementation" — true, and no use to anyone
 * holding the phone.
 */
export const PORTRAIT_FAILED =
  "GRIDGO couldn't save your photo. Check this phone's connection, then try again.";

export const PORTRAIT_GONE =
  "GRIDGO couldn't find that photo on this phone any more. Choose it again.";

type ImagePickerNative = typeof import("expo-image-picker");
type DocumentPickerNative = typeof import("expo-document-picker");
type FileSystemNative = typeof import("expo-file-system");

let imagePickerNative: ImagePickerNative | null | undefined;
let documentPickerNative: DocumentPickerNative | null | undefined;
let fileSystemNative: FileSystemNative | null | undefined;

/**
 * Whether a native Expo module is compiled into this binary.
 *
 * `require("expo-image-picker")` still throws `Cannot find native module
 * 'ExponentImagePicker'` when the JS package is present and the APK is not,
 * and LogBox reports that throw as uncaught even from a try/catch — which is
 * the red overlay on Change photo. Probe first; never load the JS package
 * unless the native module is actually there.
 */
function optionalNative(name: string): unknown {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { requireOptionalNativeModule } = require("expo-modules-core") as {
      requireOptionalNativeModule: (moduleName: string) => unknown;
    };
    return requireOptionalNativeModule(name);
  } catch {
    return null;
  }
}

/**
 * The cropped library picker, or null when this binary was built without it.
 *
 * Same shape as `getNotificationsNative`: Metro evaluates the require only
 * when someone taps Change photo, and only after the native module is present.
 */
export function getImagePickerNative(): ImagePickerNative | null {
  if (imagePickerNative !== undefined) return imagePickerNative;
  if (!optionalNative("ExponentImagePicker")) {
    imagePickerNative = null;
    return null;
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    imagePickerNative = require("expo-image-picker") as ImagePickerNative;
    return imagePickerNative;
  } catch {
    imagePickerNative = null;
    return null;
  }
}

function getDocumentPickerNative(): DocumentPickerNative | null {
  if (documentPickerNative !== undefined) return documentPickerNative;
  if (!optionalNative("ExpoDocumentPicker")) {
    documentPickerNative = null;
    return null;
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    documentPickerNative = require("expo-document-picker") as DocumentPickerNative;
    return documentPickerNative;
  } catch {
    documentPickerNative = null;
    return null;
  }
}

function getFileSystemNative(): FileSystemNative | null {
  if (fileSystemNative !== undefined) return fileSystemNative;
  if (!optionalNative("FileSystem")) {
    fileSystemNative = null;
    return null;
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    fileSystemNative = require("expo-file-system") as FileSystemNative;
    return fileSystemNative;
  } catch {
    fileSystemNative = null;
    return null;
  }
}

/** A chosen picture, held until Clerk has it. */
export type PortraitAsset = {
  uri: string;
  /** A browser's own `File`, which already carries the bytes. */
  file?: File;
};

/**
 * What Clerk's multipart upload can actually send.
 *
 * Clerk appends `file` to a `FormData`, and Expo 57's fetch serializes each
 * part as bytes: a `Blob`, or anything with `bytes()`. React Native's old
 * `{ uri, name, type }` descriptor is neither, so Android refused it with
 * "Unsupported FormDataPart implementation" before a byte left the phone
 * (gridgo-client#336, the same fix as gridgo-supplier#117). An
 * `expo-file-system` `File` reads the picked image's bytes; a browser-picked
 * `File` already has them. A string is never sent — Clerk would upload the
 * path itself as the picture.
 *
 * Null only on a binary without the file system, which is said as a rebuild.
 */
export function portraitFile(asset: PortraitAsset): Blob | null {
  if (asset.file) return asset.file;
  const FileSystem = getFileSystemNative();
  if (!FileSystem) return null;
  return new FileSystem.File(asset.uri) as unknown as Blob;
}

type PickedPortrait =
  | { status: "ok"; asset: PortraitAsset }
  | { status: "cancelled" }
  | { status: "failed"; message: string };

/**
 * Prefer the cropped photo library. A USB binary built before
 * `expo-image-picker` still has the artwork file picker, which can choose an
 * image without a rebuild. On web the native probe is empty, so a file input
 * is what actually opens the dialog.
 */
async function pickPortraitAsset(): Promise<PickedPortrait> {
  if (canPickOnWeb()) {
    try {
      const picked = await pickFileOnWeb("image/*");
      if (!picked) return { status: "cancelled" };
      return { status: "ok", asset: { uri: picked.uri, file: picked.file } };
    } catch {
      return { status: "failed", message: PORTRAIT_NEEDS_REBUILD };
    }
  }

  const ImagePicker = getImagePickerNative();
  if (ImagePicker) {
    try {
      const picked = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsEditing: true,
        // The tile is square, so anything else is cropped by the frame rather
        // than by the client, and someone who centred their face would not see
        // it.
        aspect: [1, 1],
        quality: 0.8,
      });
      const asset = picked.canceled ? null : picked.assets[0];
      if (!asset) return { status: "cancelled" };
      return { status: "ok", asset: { uri: asset.uri } };
    } catch (error) {
      if (!isNativePickerMissing(error)) {
        return { status: "failed", message: PORTRAIT_LIBRARY_REFUSED };
      }
      // Fall through to the file picker already on this binary.
    }
  }

  const Documents = getDocumentPickerNative();
  if (!Documents) {
    return { status: "failed", message: PORTRAIT_NEEDS_REBUILD };
  }

  try {
    const picked = await Documents.getDocumentAsync({
      type: "image/*",
      multiple: false,
      copyToCacheDirectory: true,
    });
    if (picked.canceled) return { status: "cancelled" };
    const asset = picked.assets[0];
    if (!asset) return { status: "cancelled" };
    return { status: "ok", asset: { uri: asset.uri } };
  } catch (error) {
    if (isNativePickerMissing(error)) {
      return { status: "failed", message: PORTRAIT_NEEDS_REBUILD };
    }
    return { status: "failed", message: PORTRAIT_LIBRARY_REFUSED };
  }
}

/**
 * Choose a picture and put it on the GRIDGO sign-in.
 *
 * The library, not the camera. This picture is a photo already taken or a logo
 * already made; opening a live camera on an account screen asks someone to
 * photograph themselves to finish a form, which is not what they came here to
 * do.
 *
 * `onChosen` runs once a picture is chosen and the library is closing. Anything
 * drawn in a `Modal` waits for it: iPhone will not show the library over one,
 * and the pick then never answers.
 */
export async function changeClientPhoto(
  user: ClerkPortraitUser,
  onChosen?: () => void,
): Promise<PortraitOutcome> {
  const picked = await pickPortraitAsset();
  if (picked.status !== "ok") return picked;
  onChosen?.();
  return saveClientPhoto(user, picked.asset);
}

/** Put a chosen picture on the sign-in. Also what Try again calls. */
export async function saveClientPhoto(
  user: ClerkPortraitUser,
  photo: PortraitAsset,
): Promise<PortraitOutcome> {
  const file = portraitFile(photo);
  if (!file) return { status: "failed", message: PORTRAIT_NEEDS_REBUILD };
  if (!photo.file && !nativeFileExists(file)) return portraitGone();

  try {
    await user.setProfileImage({ file });
    // Clerk's own copy of the user is what every screen reads `imageUrl` from,
    // so it is re-read here rather than leaving the old picture on screen.
    await user.reload?.();
    return { status: "ok" };
  } catch {
    if (!photo.file && !(await nativeFileReadable(file))) return portraitGone();
    return { status: "failed", message: PORTRAIT_FAILED, photo };
  }
}

/**
 * The picked photo is only a path into the picker's cache, which Android may
 * clear while GRIDGO is in the background. Holding that path for Try again
 * would retry a file that is gone, and say "check your connection", forever.
 */
function portraitGone(): PortraitFailure {
  return { status: "failed", message: PORTRAIT_GONE, chooseAgain: true };
}

function nativeFileExists(file: Blob): boolean {
  try {
    return (file as unknown as { exists?: boolean }).exists !== false;
  } catch {
    return false;
  }
}

async function nativeFileReadable(file: Blob): Promise<boolean> {
  if (!nativeFileExists(file)) return false;
  try {
    await (file as unknown as { bytes: () => Promise<Uint8Array> }).bytes();
    return true;
  } catch {
    return false;
  }
}

function isNativePickerMissing(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /cannot find native module|ExponentImagePicker/i.test(message);
}

/* --------------------------------------------------------------------------
   The name behind the sign-in
   -------------------------------------------------------------------------- */

export type ClerkNameUser = {
  update: (params: { firstName: string; lastName: string }) => Promise<unknown>;
  reload?: () => Promise<unknown>;
};

/**
 * The whole name, as the two fields Clerk stores.
 *
 * Split the way sign-up splits it — anything past the first word is the
 * surname — with one difference: `lastName` is always sent, empty when the
 * name is one word. Sign-up can leave it out because there is nothing to
 * replace; here, leaving it out kept the old surname, so "Ana" saved as
 * "Ana Maria Bautista" (gridgo-client#337). Clerk's instances do not require a
 * last name, and its serializer sends `""` as `last_name=`, which clears it.
 */
export function clerkName(fullName: string): { firstName: string; lastName: string } {
  const { firstName, lastName = "" } = splitFullName(fullName);
  return { firstName, lastName };
}

export const CLERK_NAME_KEPT =
  "Your details are saved. GRIDGO could not update the name on your sign-in as well — try again in a moment, and it will catch up.";

/**
 * Put the corrected name on the sign-in too.
 *
 * Deliberately separate from the GRIDGO save and deliberately allowed to fail
 * on its own: GRIDGO's copy is the one a supplier prints against, so it is
 * written first and its refusal is what stops the save. Clerk falling over
 * afterwards leaves the two names apart for a moment, which is worth a
 * sentence and is not worth throwing away a correction that already landed.
 */
export async function syncClerkName(
  user: ClerkNameUser,
  fullName: string,
): Promise<{ status: "ok" } | { status: "failed" }> {
  const trimmed = fullName.trim();
  if (!trimmed) return { status: "ok" };

  try {
    await user.update(clerkName(trimmed));
    await user.reload?.();
    return { status: "ok" };
  } catch {
    return { status: "failed" };
  }
}

/* --------------------------------------------------------------------------
   The sign-in email
   -------------------------------------------------------------------------- */

/** Clerk's email-address resource, down to what this flow uses. */
export type ClerkEmailAddress = {
  id: string;
  emailAddress: string;
  prepareVerification: (params: { strategy: "email_code" }) => Promise<unknown>;
  attemptVerification: (params: { code: string }) => Promise<unknown>;
};

export type ClerkEmailUser = {
  createEmailAddress: (params: { email: string }) => Promise<ClerkEmailAddress>;
  update: (params: { primaryEmailAddressId: string }) => Promise<unknown>;
  reload?: () => Promise<unknown>;
};

export const EMAIL_ALREADY_REGISTERED =
  "That email already has a GRIDGO sign-in. Use a different address, or sign in with the account that owns it.";

export const EMAIL_UNCHANGED = "That is already the email on this account.";

const EMAIL_SEND_FAILED =
  "GRIDGO could not send a code to that address. Check this phone's connection and try again.";

const EMAIL_CONFIRM_FAILED =
  "That code was not accepted. Check the six digits in the email, or send another code.";

const EMAIL_PRIMARY_FAILED =
  "Your new address is verified, but GRIDGO could not make it the one you sign in with. Try again in a moment.";

/**
 * GRIDGO kept its own address because another client already has it.
 *
 * Named rather than implied. The sign-in genuinely moved, so telling the client
 * "nothing happened" would be false, and telling them "your email changed"
 * would be false the next time they read this screen.
 */
export function emailKeptByGridgo(clerkEmail: string, gridgoEmail: string): string {
  return `You now sign in with ${clerkEmail}. GRIDGO already has an account on that address, so this account's GRIDGO email is still ${gridgoEmail}. Ask Operations to sort out which account it belongs to.`;
}

/** What is wrong with the address as typed, before a round trip is spent. */
export function newEmailProblem(value: string, current: string): string | null {
  const trimmed = value.trim();
  // Sign-up's own wording, imported rather than rewritten: a client told one
  // thing while opening the account and another while correcting the same
  // detail learns that neither sentence means anything.
  const check = checkSignupField("email", { ...EMPTY_SIGNUP, email: trimmed });
  if (!check.ok) return check.reason;
  if (trimmed.toLowerCase() === current.trim().toLowerCase()) return EMAIL_UNCHANGED;
  return null;
}

export type EmailStepOutcome<T> =
  | { status: "ok"; value: T }
  /** Somebody already signs in with it. Not a retry and not a takeover. */
  | { status: "already_registered" }
  | { status: "failed"; message: string };

/**
 * Add the address to the sign-in and send it a code.
 *
 * Nothing is primary yet. An address Clerk holds but has not verified cannot
 * sign anyone in, so a client who abandons this halfway is exactly where they
 * started.
 */
export async function startEmailChange(
  user: ClerkEmailUser,
  address: string,
): Promise<EmailStepOutcome<ClerkEmailAddress>> {
  let created: ClerkEmailAddress;
  try {
    created = await user.createEmailAddress({ email: address.trim() });
  } catch (error) {
    if (isAlreadyRegistered(error)) return { status: "already_registered" };
    return { status: "failed", message: clerkErrorMessage(error, EMAIL_SEND_FAILED) };
  }

  try {
    await created.prepareVerification({ strategy: "email_code" });
  } catch (error) {
    return { status: "failed", message: clerkErrorMessage(error, EMAIL_SEND_FAILED) };
  }
  return { status: "ok", value: created };
}

/** Send the code again to an address that is already waiting on one. */
export async function resendEmailCode(
  address: ClerkEmailAddress,
): Promise<EmailStepOutcome<null>> {
  try {
    await address.prepareVerification({ strategy: "email_code" });
    return { status: "ok", value: null };
  } catch (error) {
    return { status: "failed", message: clerkErrorMessage(error, EMAIL_SEND_FAILED) };
  }
}

/**
 * Confirm the code, then make the address the one that signs in.
 *
 * Both halves belong together: an address verified but never made primary is a
 * client who answered their email and still signs in with the old one, with
 * nothing on screen saying so.
 */
export async function confirmEmailChange(
  user: ClerkEmailUser,
  address: ClerkEmailAddress,
  code: string,
): Promise<EmailStepOutcome<string>> {
  try {
    await address.attemptVerification({ code: code.trim() });
  } catch (error) {
    return { status: "failed", message: clerkErrorMessage(error, EMAIL_CONFIRM_FAILED) };
  }

  try {
    await user.update({ primaryEmailAddressId: address.id });
    await user.reload?.();
  } catch (error) {
    if (isAlreadyRegistered(error)) return { status: "already_registered" };
    return { status: "failed", message: clerkErrorMessage(error, EMAIL_PRIMARY_FAILED) };
  }
  return { status: "ok", value: address.emailAddress };
}

/**
 * Clerk saying the address belongs to somebody else.
 *
 * The code is the reliable half; the sentence is checked as well because a
 * refusal that arrives without one still has to reach the client as the right
 * refusal rather than as a connection problem.
 */
function isAlreadyRegistered(error: unknown): boolean {
  const code = clerkErrorCode(error);
  if (code === "form_identifier_exists" || code === "identifier_already_signed_in") {
    return true;
  }
  return /already .*(taken|in use|exists)|is taken/i.test(clerkErrorMessage(error, ""));
}

/* --------------------------------------------------------------------------
   The sign-in password
   -------------------------------------------------------------------------- */

/**
 * Verified against the installed package rather than assumed:
 * `node_modules/@clerk/expo/node_modules/@clerk/shared/dist/types/user.d.ts`
 * declares `updatePassword(params: UpdateUserPasswordParams)` on
 * `UserResource`, with `newPassword`, an optional `currentPassword` and an
 * optional `signOutOfOtherSessions`. So this is the user-resource change, not
 * the signed-out `signIn` recovery flow — the client is already signed in, and
 * mailing them a reset code to change a password they know would be a longer
 * road to the same place.
 */
export type ClerkPasswordUser = {
  updatePassword: (params: {
    newPassword: string;
    currentPassword?: string;
    signOutOfOtherSessions?: boolean;
  }) => Promise<unknown>;
  /** False for an account that only ever signed in with Google. */
  passwordEnabled?: boolean;
};

export type PasswordField = "current" | "next" | "confirm";

export type PasswordDraft = {
  current: string;
  next: string;
  confirm: string;
};

export const EMPTY_PASSWORD_DRAFT: PasswordDraft = { current: "", next: "", confirm: "" };

export const PASSWORD_WRONG_CURRENT =
  "That is not your current password. Type the one you sign in with now, or sign out and use “Forgot password”.";

export const PASSWORD_NO_PASSWORD_SET =
  "Keep using the sign-in method you chose when you created this account.";

const PASSWORD_FAILED =
  "GRIDGO could not change your password. Check this phone's connection and try again.";

export const PASSWORD_CHANGED =
  "You’re still signed in here. Your other devices have been signed out.";

/** What still stops the change, per field. Nothing here costs a round trip. */
export function passwordProblems(draft: PasswordDraft): Partial<Record<PasswordField, string>> {
  const problems: Partial<Record<PasswordField, string>> = {};

  if (!draft.current) {
    problems.current = "Enter the password you sign in with now.";
  }

  const next = newPasswordProblem(draft.next);
  if (next) {
    problems.next = next;
  } else if (draft.next && draft.next === draft.current) {
    problems.next = "This is the password you already have. Choose a different one.";
  }

  if (draft.confirm !== draft.next) {
    problems.confirm = "These do not match. Type the new password again.";
  }
  return problems;
}

export function passwordReady(draft: PasswordDraft): boolean {
  return Object.keys(passwordProblems(draft)).length === 0;
}

export type PasswordOutcome =
  | { status: "verify" }
  | { status: "ok" }
  /** Clerk would not take the current password. Points at that field. */
  | { status: "wrong_current" }
  | { status: "new_password_refused"; message: string }
  | { status: "failed"; message: string };

/**
 * Change the password on the sign-in.
 *
 * `signOutOfOtherSessions` is on and is not offered as a choice. Somebody
 * changing a password on a phone is either tidying up or locking somebody out,
 * and the second reason is the one that matters — a checkbox that lets the
 * other session survive is a checkbox that will be missed by whoever most
 * needed it. The screen says plainly that this is what happens.
 */
export async function changeSignInPassword(
  user: ClerkPasswordUser,
  draft: PasswordDraft,
): Promise<PasswordOutcome> {
  try {
    await user.updatePassword({
      currentPassword: draft.current,
      newPassword: draft.next,
      signOutOfOtherSessions: true,
    });
    return { status: "ok" };
  } catch (error) {
    if (clerkErrorCode(error) === "session_reverification_required") return { status: "verify" };
    if (isWrongPassword(error)) return { status: "wrong_current" };
    const refusal = clerkPasswordError(error);
    if (refusal) return { status: "new_password_refused", message: refusal };
    return { status: "failed", message: clerkErrorMessage(error, PASSWORD_FAILED) };
  }
}

/**
 * Clerk refusing the current password, rather than the new one.
 *
 * Worth telling apart because the two land on different fields: a client
 * pointed at the new password when the old one was the typo retypes the wrong
 * thing until they give up.
 */
function isWrongPassword(error: unknown): boolean {
  const errors = (error as { errors?: unknown } | null)?.errors;
  if (Array.isArray(errors) && errors.some(isCurrentPasswordError)) return true;
  return /current password|incorrect password|password is incorrect/i.test(
    clerkErrorMessage(error, ""),
  );
}

/** Restated where the screen needs it, so the rule is written in one place. */
export { PASSWORD_RULE };
