# Budget

A customizable personal budgeting web app: spending, biweekly paychecks, car loan payoff, food and everything else. The card-and-bottom-nav design follows [Kalpesh209/flutter_budget_tracking_app](https://github.com/Kalpesh209/flutter_budget_tracking_app), rebuilt as a working app with real data.

## Use it

Live at **https://lcalaff.github.io/budget-app/**

Install on your phone so it opens like an app and works offline:
- **iPhone (Safari):** open the link → Share → *Add to Home Screen*.
- **Android (Chrome):** open the link → ⋮ menu → *Add to Home screen* / *Install app*.

Every push to `main` rebuilds and redeploys the site automatically (GitHub Actions → Pages).

## Run it locally

```powershell
npm install
npm run dev
```

Open http://localhost:5173. Other commands:

```powershell
npm test         # unit tests for money, budget, paycheck, loan, CSV and backup logic
npm run build    # production build in dist/ (installable PWA)
```

## What it does

- **Home**: month summary, paychecks received vs. expected (flags 3-paycheck months), top budgets, spending by area (Car, Food, Housing…), loans, recent activity. Widgets can be shown, hidden and reordered in Settings.
- **Activity**: every transaction by day, with search, filters, a day-by-day spending strip and bulk recategorize/delete.
- **Recurring expenses**: set *Repeat* when adding an expense (weekly, every 2 weeks, monthly, yearly) and it's logged each time it comes due. Missed ones are added when you next open the app. Change, pause or stop them in Settings → Recurring expenses.
- **Budget**: monthly limit per category, with green/amber/red bars, optional rollover of leftovers, one-month overrides and "copy last month".
- **Reports**: spending donut (by category or area), income vs. spending, category trends, savings rate, CSV export.
- **Loans**: balance, principal and interest paid, payoff date, amortization schedule and a "what if I pay extra" slider. Expenses logged in the loan's category count as payments.
- **Customize**: categories (name, group, icon, color, limit, rollover, archive, merge), accounts, income sources, accent color, light/dark, currency.
- **Import**: bank/card CSV with column mapping, duplicate detection and auto-categorizing (your rules → past payees → common merchants). Fixes you make become rules.

## Your data

Everything is stored in your browser's IndexedDB on the device you use; nothing is uploaded. Use **Settings → Back up everything** to save a file, and **Restore from backup** to move data between devices. Home reminds you when a backup is due.

**Settings → Passcode lock** encrypts the stored data and every new backup (PBKDF2 + AES-256-GCM, in the browser). A forgotten passcode can't be recovered. While it's on, only an encrypted copy is on disk; the open app works from memory and re-saves after each change (`src/db/vault.ts`).

## Code map

- `src/db/`: Dexie schema, seed categories, React hooks
- `src/lib/`: pure logic (`money`, `budget`, `paychecks`, `recurring`, `loan`, `csvImport`, `backup`) with tests
- `src/screens/`: one file per screen; `src/components/`: shared UI and the add/edit sheet
