# Sika

Sika is an Android-first Expo / React Native mobile app for planning a monthly budget and tracking spending through a repeating shopping and bills list, backed by per-user **Firebase Authentication** and **Cloud Firestore**.

Built with **Expo SDK 58**, **Expo Router**, **TypeScript**, **Firebase JS SDK (modular)**, **React Native Reanimated**, **react-native-svg**, **lucide-react-native**, **Plus Jakarta Sans**, **expo-network**, and **Zustand** — using only Expo Go–compatible libraries.

---

## Architecture

Screens and components never import Firebase directly. Every read and write flows through hooks into services and repositories:

```text
+-------------------------------------------------------------------+
|  Screens & Components  (src/app/, src/components/)                |
|  - (auth): Landing, Sign In, Sign Up                              |
|  - (app)/(tabs): Home, Overview, Budget Items                     |
|  - (app) modals: Create Budget, Add/Edit Item, Settings           |
+---------------------------------+---------------------------------+
                                  |
                                  v
+-------------------------------------------------------------------+
|  Hooks & Session State (src/hooks/, src/contexts/, src/store/)    |
|  - useAuth()             Auth & live profile subscription         |
|  - useSelectedMonth()    Shared YYYY-MM month across screens      |
|  - useMonthData(month)   3 scoped onSnapshot listeners + viewModel|
|  - useBudgetActions()    Service writes, optimistic ticks, toasts |
|  - useNetworkStatus()    Offline banner via expo-network          |
+---------------------------------+---------------------------------+
                                  |
                                  v
+-------------------------------------------------------------------+
|  Domain Services (src/services/)                                  |
|  - AuthService           Sign up/in/out, profile, re-auth, delete |
|  - BudgetService         Budget writes + pure summary/breakdown   |
|  - ItemService           Repeating item rules + purchase snapshot |
+---------------------------------+---------------------------------+
                                  |
                                  v
+-------------------------------------------------------------------+
|  Repositories & Converters (src/repositories/, src/data/converters)
|  - ONLY layer importing firebase/firestore                        |
|  - UserRepository, ItemRepository, MonthRepository, RecordRepo    |
+---------------------------------+---------------------------------+
                                  |
                                  v
+-------------------------------------------------------------------+
|  Firebase (src/lib/firebase.ts)                                   |
|  - Firebase Auth (AsyncStorage persistence on native)             |
|  - Cloud Firestore (per-user subcollections + firestore.rules)    |
+-------------------------------------------------------------------+
```

---

## Data model

All money values are stored in **integer minor units** (e.g. pesewas: `₵45.50` -> `4550`) and converted only at the UI input/display boundary (`src/lib/money.ts`).

```text
users/{uid}                                       -> UserProfile
  uid, name, email, createdAt, updatedAt

users/{uid}/items/{itemId}                        -> BudgetItem (repeating template)
  name, category ('food'|'household'|'transport'|'utilities'|'health'|'savings'|'other'),
  budgetedAmount (int minor), isEstimate (bool), note? (<=200 chars),
  startMonth ('YYYY-MM'), endMonth ('YYYY-MM' | null),
  createdAt, updatedAt

users/{uid}/months/{monthKey}                     -> MonthBudget (doc ID = 'YYYY-MM')
  monthKey, totalBudget (int minor), createdAt, updatedAt

users/{uid}/months/{monthKey}/records/{itemId}    -> ItemRecord (per-month purchase state)
  itemId, monthKey, purchased (bool),
  actualAmount (int minor | null), purchasedAt (Timestamp | null), updatedAt
```

---

## How monthly repetition works

Monthly lists are derived per viewed month (`YYYY-MM`) from `BudgetItem` templates and `ItemRecord` documents:

- **Active items in month `M`:** An item appears in `M` when `startMonth <= M` and (`endMonth == null` or `M <= endMonth`). Viewing a new or future month automatically derives all active templates unticked without writing any documents.
- **Month rollover:** If a viewed month has no `MonthBudget` document yet, Sika reads the previous month's budget (`1` doc read) and displays a banner (`"No budget set for {Month}. Use last month's budget (X)?"`) with a one-tap copy action via `MonthRepository.setBudget`. Viewing a month never auto-writes to Firestore.
- **Adding an item:** Sets `startMonth` to the currently viewed month and `endMonth: null`, so it repeats every month from then on without altering past months.
- **Item names:** Adding or renaming an item checks names case-insensitively across all retained items, including past and future months. Use a distinct name and notes for extra details. Offline checks use the last downloaded item list and local changes; names added on another device while offline may not be detected.
- **Editing an item template:** Updates `budgetedAmount` for unbought items in the current and future months. Already-purchased items keep their recorded `actualAmount` snapshot in `records/{itemId}`, so historical spending never shifts.
- **Deleting an item:** If the item started in the current month (or later), it is hard-deleted along with its records in a batch. Otherwise it is soft-removed by setting `endMonth = previousMonthKey(M)` and deleting records from `M` onward, preserving past months' history.
- **Estimated items:** Marked with a `~` prefix; ticking an estimated item opens an actual-price confirmation sheet pre-filled with the estimate.

---

## Firestore queries & approximate read counts per screen

Month subscriptions are scoped to a single `uid` and `monthKey` (`YYYY-MM`). The item form also subscribes to all of the user's item templates for duplicate-name checks. Listeners unsubscribe automatically on unmount, month change, or sign-out.

| Screen / Hook | Queries / Listeners | Approx. initial reads (N = active items, P = purchased records) |
| --- | --- | --- |
| **Auth / App shell** (`AuthContext`) | `onSnapshot` on `users/{uid}` | 1 doc read per session |
| **Home** (`useMonthData(M)`) | 1. `onSnapshot` `users/{uid}/months/{M}`<br>2. `onSnapshot` `users/{uid}/items` where `startMonth <= M` ordered by `startMonth ASC, createdAt ASC`<br>3. `onSnapshot` `users/{uid}/months/{M}/records`<br>4. *(Only if month doc missing)* `getDoc` `users/{uid}/months/{M-1}` | `1 + N + P` (+1 if rollover check runs) |
| **Budget Items** (`useMonthData(M)`) | Same 3 scoped listeners for `M` (+1 rollover check if budget missing) | `1 + N + P` |
| **Overview** (`useMonthData(M)`) | Same 3 scoped listeners for `M` (+1 rollover check if budget missing) | `1 + N + P` |
| **Create Budget modal** (`useMonthData(targetMonth)`) | Same 3 scoped listeners for `targetMonth` | `1 + N + P` |
| **Add / Edit Item modal** (`useMonthData(M)`) | Same 3 scoped listeners for `M`, plus all item templates for name checks | `1 + N + P + A` (A = all retained items) |
| **Settings** | Reuses `AuthContext` profile listener | 0 extra reads |

*Note on offline behavior:* Because the Firebase JS SDK on React Native only provides an in-memory cache (no IndexedDB disk persistence), Sika implements its own local-first persistence and background sync layer on top of `@react-native-async-storage/async-storage` and `@react-native-community/netinfo` (both Expo Go compatible).

---

## Local-first persistence & background sync

### Architecture of the local layer

- **Client-generated IDs (`src/local/id.ts`):** New items receive a deterministic 20-character Firestore-style ID and client-side `Timestamp` on the device before any network call. Purchase records already use `itemId` as their document ID.
- **Per-uid LocalStore (`src/local/LocalStore.ts`):** Persisted in AsyncStorage under `sika:v1:*:{uid}`:
  - **Read cache (`months`):** Last known authoritative server state per month (`budget`, `previousMonthBudget`, `items`, `records`), updated whenever a non-cache Firestore snapshot arrives and hydrated on app start so screens render immediately even offline after an app restart.
  - **Item-name cache (`items`):** Last authoritative list of all item templates, used alongside pending changes to check names offline.
  - **Outbox (`outbox`):** Ordered FIFO queue of pending mutations (`addItem`, `updateItem`, `removeItem`, `setPurchased`, `setMonthBudget`), durably persisted on every enqueue.
  - **Failed list (`failed`):** Permanently failed operations surfaced to the user with **Retry** and **Discard** actions so data is never silently dropped.
- **Merged view reducer (`src/local/applyPending.ts`):** Pure reducer computing `view = cached server state + pending/failed outbox ops`, plus per-item sync badges (`synced`, `pending`, `failed`). `useMonthData` feeds the merged state into the unchanged pure `BudgetService` summary and breakdown functions.
- **Instant services:** `ItemService` and `BudgetService` validate inputs, commit to `LocalStore`, trigger `SyncEngine` in the background, and resolve in milliseconds without awaiting Firestore server acknowledgment. Repositories remain the only layer importing `firebase/firestore`.

### Sync lifecycle (`src/sync/SyncEngine.ts`)

1. **Single-flight FIFO flush:** Only one flush runs at a time, draining the active user's outbox in strict FIFO order and removing each op once Firestore acknowledges it.
2. **Triggers:** After every local enqueue, on app start once auth is ready, when `AppState` returns to `active`, when `@react-native-community/netinfo` reports connectivity returning, and when a Firestore snapshot arrives with `metadata.fromCache === false`.
3. **Retries & error classification:**
   - **Transient failures** (`unavailable`, `deadline-exceeded`, `network-request-failed`, `NETWORK_ERROR`) retry with exponential backoff plus jitter (capped at 60s).
   - **Permanent failures** (`permission-denied`, `invalid-argument`, validation errors) move to the **failed** list without blocking subsequent ops, and show a banner + Settings section with **Retry** and **Discard**.
4. **Account isolation:** Every key and flush is scoped to `uid`. Signing out pauses syncing and keeps the user's outbox on the device (with a warning if unsynced changes exist) so changes sync the next time that account signs in. Account deletion permanently clears that user's local cache and outbox.

### Conflict policy

- **Last write wins per document** by client timestamp (`updatedAtMs` / `createdAt`).
- **Delete wins over edit:** A hard-delete (or soft-remove ending before the viewed month) supersedes earlier or concurrent edits to the same item.
- **Idempotent replays:** Writes use `setDoc(..., { merge: true })` on deterministic document paths with client-supplied `Timestamp` values (preserving `createdAt` on updates/replays), and deletes are naturally idempotent, so replaying an op after a crash or retry never creates duplicates.

### Limitations

- Web-style Firestore IndexedDB persistence is not available in React Native with the Firebase JS SDK; offline durability is therefore provided by Sika's AsyncStorage read cache and outbox rather than Firestore's internal cache.
- Auth account-management operations (sign in/up, email/password change, account deletion) still require an active internet connection.
- Concurrent edits to the same document from two devices while both are offline resolve via last-write-wins by client clock rather than field-level CRDTs.
- Item-name checks are not atomic across devices; concurrent or offline additions can still result in duplicate names.

---

## Manual QA checklist (offline & sync)

1. **Airplane mode on:** Add 5 items quickly with **"Save & add another"**; all 5 appear instantly with the offline banner and per-item pending (cloud-with-clock) icons.
2. **Cold restart offline:** Kill the app while still offline, then reopen offline; all cached data and the 5 pending items are still visible.
3. **Reconnect:** Turn the connection back on; pending icons clear, the offline banner disappears, **"All changes synced"** appears briefly, and the items exist in the Firebase Console with no duplicates.
4. **Offline edits & ticks:** Tick/untick items, edit an item, and update the month budget while offline, then reconnect; the final state matches in Firestore.
5. **Permanent error handling:** Force a `permission-denied` op; it moves to the failed list ("1 change couldn't be saved" with Retry & Discard) without blocking subsequent ops.
6. **Sign out with pending changes:** Attempt to sign out while ops are pending; the unsynced-changes warning appears, and after signing back in, the pending changes sync automatically.

---

## Month-end budget notifications & Notification Center

Sika sends **local-only** notifications (no FCM, no push tokens, no server, no Cloud Functions) summarizing how you did at the end of each month, and stores every summary in the **in-app Notification Center** (`/notifications`) opened from the **bell icon on Home**.

### How scheduling works

- **Single scheduled notification per active month:** `NotificationService.syncCurrentMonthSchedule()` schedules one local notification via `expo-notifications` (wrapped behind `src/notifications/NotificationScheduler.ts`, the only file importing `expo-notifications`) with the deterministic identifier `budget-result-YYYY-MM`, firing at **09:00 device-local time on the 1st of the following month** using a `DATE` trigger on the `budget-results` Android channel.
- **Precomputed & automatically refreshed:** Because local notifications cannot run code at delivery time, the title and body are precomputed from `evaluateMonth()` (`src/lib/monthResult.ts`) and `buildMonthResultNotificationCopy()` (`src/lib/notificationCopy.ts`). Whenever the current month's budget, items, or purchase records change (debounced ~1s), on app start once auth is ready, and on foreground resume, Sika cancels and reschedules `budget-result-YYYY-MM` with the latest numbers. If the month is currently `skipped` (no budget doc, 0 budget, or no purchased items), any scheduled notification for it is cancelled.
- **Account safety:** Signing out or deleting an account calls `cancelAll()` so scheduled notifications for one user can never fire for another account on the same device.
- **Expo Go vs development builds:** Local notifications in `expo-notifications` remain supported in **Expo Go** on Android in Expo SDK 58 (only remote push notifications were removed from Expo Go). For custom Android notification icons/accent colors configured via the `expo-notifications` config plugin in `app.json`, use a development build (`npx expo run:android` or `npx eas-cli@latest build --profile development`).

### Why catch-up exists

- Local notifications cannot execute background code when they fire, and users may dismiss or never tap them (or have OS notifications disabled).
- On app start, on foreground resume, and when a notification arrives in the foreground, `NotificationService.finalizeClosedMonths()` inspects every closed month in the last 12 months whose 09:00 trigger on the 1st has passed. For each month without a `result-YYYY-MM` inbox entry, it evaluates the month and creates a deterministic snapshot via the local-first outbox (`skipped` months are ignored).
- Catch-up is idempotent via the deterministic `result-YYYY-MM` ID (`setDoc` + `{ merge: true }` without overwriting `readAt`), never fires retroactive OS notifications, and snapshots are immutable once created.

### Limitations of local notifications

- **Battery optimization & Doze mode:** Sika intentionally does not request exact-alarm permissions (`SCHEDULE_EXACT_ALARM` / `USE_EXACT_ALARM`). Under Android Doze mode or aggressive OEM battery optimization, delivery may be delayed by several minutes (or until the device wakes).
- **Device reboot on Android:** `expo-notifications` persists scheduled local notifications across device reboots using `RECEIVE_BOOT_COMPLETED` in development/production builds, though some OEMs (e.g., Xiaomi/MIUI, Samsung, Huawei) restrict boot receivers until the app is opened once or exempted from battery optimization. Even if an OS notification is missed after a reboot, the catch-up job guarantees the in-app Notification Center entry is still created the next time Sika opens.
- **Stale content if edited on another device:** If you edit the current month on Device B and never reopen Sika on Device A before the 1st, Device A's scheduled OS notification will show the numbers from when Device A last synced. Opening the app immediately shows the accurate snapshot in the Notification Center.

### Manual QA checklist (notifications)

1. **Permission grant & deny:** Sign in as a new user; verify no permission prompt appears on first launch. Save your first monthly budget; confirm the pre-permission explainer sheet appears. Test both **Enable notifications** (grant) and **Not now / Deny** (verify in-app summaries still work and Settings shows the denied hint with **Open system settings**).
2. **Within-budget & exceeded flows (dev tools):** In `__DEV__`, open **Settings** -> tap **"Sika · Dev build (tap for dev tools)"** -> trigger **"Test within-budget (5s)"** and **"Test exceeded-budget (5s)"**, plus **"Simulate month end"**. Verify both notification copy variants and inbox cards (lime trophy for within, pink alert for exceeded).
3. **Warm & cold tap deep links:** Tap a fired notification while the app is open/backgrounded (warm) and after force-closing the app (cold). Verify Sika opens `/notifications`, marks that entry as read, and highlights it. Tap an inbox card and verify it opens **Overview** for that entry's month (`?month=YYYY-MM`).
4. **Live unread badge, mark all read & delete:** Verify the Home bell badge updates live (and caps at `9+`), **"Mark all read"** clears unread dots and disables when 0 unread, and long-pressing (or tapping the trash icon on) a card deletes it.
5. **Account isolation:** Schedule a notification (or save a budget with purchases), sign out, and sign into another account; verify nothing scheduled from the previous user fires.
6. **Offline behavior:** Enable Airplane mode, run **"Simulate month end"** (or mark read / delete); verify the inbox and badge update immediately offline and sync without duplicates upon reconnecting.
7. **Phone restart (Android):** Schedule a notification (or set up the current month's budget + a purchased item), reboot the Android device, and verify whether the scheduled notification survives reboot (note any OEM battery-restriction behavior per the Limitations section above).

---

## Environment variables

Copy `.env.example` to `.env` (gitignored) and populate your Firebase web app config:

- `EXPO_PUBLIC_FIREBASE_API_KEY`
- `EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN`
- `EXPO_PUBLIC_FIREBASE_PROJECT_ID`
- `EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET`
- `EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID`
- `EXPO_PUBLIC_FIREBASE_APP_ID`

To change the currency prefix, update `CURRENCY_SYMBOL` in `src/config.ts`.

---

## How to run & test

```bash
cp .env.example .env  # Fill in your Firebase web app config
npm install
npx expo start --android
```

Validation commands:

```bash
npx tsc --noEmit      # TypeScript type-check
npx expo lint         # ESLint check
npm test              # Unit tests (money, months, view model, auth, services)
npm run test:rules    # Firestore security rules tests against the local Firebase Emulator
```

*Dev-only sample data:* In development builds (`__DEV__`), open **Settings** and tap the subtle **"Sika · Dev build (tap for dev tools)"** footer at the bottom to populate the signed-in account with 2 months of realistic sample data through `BudgetService` and `ItemService`.

---

## Android release build for a phone

The `preview` EAS build profile produces an installable release APK without developer tools or a development server. To build it:

1. Sign in with `npx eas-cli@latest login`, then run `npx eas-cli@latest build:configure --platform android` to link the project to your Expo account.
2. In the project's Expo dashboard, add the six Firebase variables listed above to the **preview** environment. The gitignored `.env` file is not uploaded to EAS. These `EXPO_PUBLIC_` values are embedded in the app and must not contain secrets.
3. Run `npx eas-cli@latest build --platform android --profile preview`. Follow the prompts to choose an Android application ID and configure signing; keep the same ID and signing key for future updates.
4. Open the completed build's APK link on your Android phone, download it, and allow installation from that source if prompted.

The APK link provides access to the build, so share it only with trusted testers. A Google Play developer account is not needed for direct installation.

---

## Deploying Firestore rules & indexes

With the Firebase CLI installed and authenticated (`firebase login`), run:

```bash
firebase deploy --only firestore:rules,firestore:indexes --project <your-project-id>
```

If you have set a default project alias via `firebase use <your-project-id>`, you can omit `--project`:

```bash
firebase deploy --only firestore:rules,firestore:indexes
```

The required composite index on `items` (`startMonth ASC, createdAt ASC`) is declared in `firestore.indexes.json`.

---

## Project structure

```text
src/
  app/
    _layout.tsx              # Root Stack, fonts, ToastProvider, AuthProvider, Stack.Protected
    (auth)/                  # Welcome landing, Sign In, Sign Up
    (app)/
      _layout.tsx            # Authenticated Stack + modal sheets
      (tabs)/
        _layout.tsx          # Custom floating pill BottomNav (Home, Overview, Items)
        index.tsx            # Home ("Hi, {firstName}" + Budget Overview + Recently bought)
        overview.tsx         # Month Overview (SVG BubbleChart + dark Purchased sheet)
        items.tsx            # Budget Items (month switcher, filters, optimistic tick-off, FAB)
      create-budget.tsx      # Lavender modal with custom numeric keypad
      item-form.tsx          # Add / Edit item modal with custom keypad & category chips
      settings.tsx           # Profile, email/password, sign out, delete account (+ __DEV__ seed)
  components/                # Reusable UI + OfflineBanner, Skeletons, ErrorCard, EmptyStateCard, RolloverBanner
  contexts/AuthContext.tsx   # Firebase Auth + live profile subscription + session reset on sign-out
  data/converters/           # Typed FirestoreDataConverters (Timestamp <-> Date)
  dev/seedSampleData.ts      # __DEV__-only sample data helper (never called in production)
  hooks/                     # useSelectedMonth, useMonthData, useBudgetActions, useNetworkStatus
  lib/                       # firebase.ts, money.ts, months.ts, monthViewModel.ts, errors.ts, auth*
  models/                    # UserProfile, BudgetItem, MonthBudget, ItemRecord
  repositories/              # Firestore CRUD, scoped queries, batches & transactions
  services/                  # AuthService, BudgetService, ItemService, DI container
  store/sessionStateStore.ts # Ephemeral selectedMonth & optimistic tick overrides
  theme/                     # Palette, spacing/radii, Plus Jakarta Sans typography
tests/
  firestore.rules.test.ts    # Automated Firestore security rules tests (Firebase Emulator)
```
