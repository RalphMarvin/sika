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

All money values are stored in **integer minor units** (e.g. cents/pesewas: `$45.50` -> `4550`) and converted only at the UI input/display boundary (`src/lib/money.ts`).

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
- **Editing an item template:** Updates `budgetedAmount` for unbought items in the current and future months. Already-purchased items keep their recorded `actualAmount` snapshot in `records/{itemId}`, so historical spending never shifts.
- **Deleting an item:** If the item started in the current month (or later), it is hard-deleted along with its records in a batch. Otherwise it is soft-removed by setting `endMonth = previousMonthKey(M)` and deleting records from `M` onward, preserving past months' history.
- **Estimated items:** Marked with a `~` prefix; ticking an estimated item opens an actual-price confirmation sheet pre-filled with the estimate.

---

## Firestore queries & approximate read counts per screen

All subscriptions are scoped to a single `uid` and `monthKey` (`YYYY-MM`), with no unbounded history scans. Listeners unsubscribe automatically on unmount, month change, or sign-out.

| Screen / Hook | Queries / Listeners | Approx. initial reads (N = active items, P = purchased records) |
| --- | --- | --- |
| **Auth / App shell** (`AuthContext`) | `onSnapshot` on `users/{uid}` | 1 doc read per session |
| **Home** (`useMonthData(M)`) | 1. `onSnapshot` `users/{uid}/months/{M}`<br>2. `onSnapshot` `users/{uid}/items` where `startMonth <= M` ordered by `startMonth ASC, createdAt ASC`<br>3. `onSnapshot` `users/{uid}/months/{M}/records`<br>4. *(Only if month doc missing)* `getDoc` `users/{uid}/months/{M-1}` | `1 + N + P` (+1 if rollover check runs) |
| **Budget Items** (`useMonthData(M)`) | Same 3 scoped listeners for `M` (+1 rollover check if budget missing) | `1 + N + P` |
| **Overview** (`useMonthData(M)`) | Same 3 scoped listeners for `M` (+1 rollover check if budget missing) | `1 + N + P` |
| **Create Budget modal** (`useMonthData(targetMonth)`) | Same 3 scoped listeners for `targetMonth` | `1 + N + P` |
| **Add / Edit Item modal** (`useMonthData(M)`) | Same 3 scoped listeners for `M` | `1 + N + P` |
| **Settings** | Reuses `AuthContext` profile listener | 0 extra reads |

*Note on offline behavior:* The Firebase JS SDK on React Native uses an in-memory cache (no persistent disk cache). `OfflineBanner` (powered by `expo-network`) surfaces connectivity loss gracefully, and writes that require server verification fail with a clear friendly error message and roll back optimistic UI rather than failing silently.

---

## Environment variables

Copy `.env.example` to `.env` (gitignored) and populate your Firebase web app config:

- `EXPO_PUBLIC_FIREBASE_API_KEY`
- `EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN`
- `EXPO_PUBLIC_FIREBASE_PROJECT_ID`
- `EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET`
- `EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID`
- `EXPO_PUBLIC_FIREBASE_APP_ID`

To change the currency symbol (e.g. from `$` to `GH₵`), update `CURRENCY_SYMBOL` in `src/config.ts`.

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
