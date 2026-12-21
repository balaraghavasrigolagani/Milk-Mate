# MilkMate — Digital Milk Booklet, Weekly Lock & Passbook System

MilkMate is a frontend-only milk delivery management and monthly billing web application built for local milk vendors (Padma serving 50 homes) and their customers. It runs completely in the browser using **HTML, CSS, and vanilla JavaScript** with `localStorage` persistence—just double-click `index.html` to start.

## Quick Start

1. Open [index.html](index.html) directly in any modern browser.
2. On first load, `loadData()` seeds **50 South Indian households**, **~60 days of daily delivery records**, **weekly statements**, and **multi-mode payments**.
3. Click **Reset Demo Data** in Admin anytime to restore the clean 50-home seed.

## Demo Credentials

- **Customer (Lakshmi Reddy — Open dispute + sample rules):** Phone `9848000001` / PIN `1234`
- **Customer (Srinivas Rao — Currently on holiday):** Phone `9848000002` / PIN `2222`
- **Customer (Kavitha Devi — Overdue balance):** Phone `9848000003` / PIN `3333`
- **Admin (Padma Devi):** Username `padma` / Password `milk1234`

## Where Each Hackathon Rule Lives

1. **Regex Form Validation (Live + Submit, Red Border + Green Tick, No `alert()`):**
   - `js/data.js`: `REGEX` (`PHONE`, `NAME`, `PIN`, `EMAIL`, `REF_NO`, `NOTE`)
   - `js/auth.js`: `setFieldValidity()`, `validateCustPhone()`, `validateCustPin()`, `validateAdminUsername()`, `validateAdminPassword()`
   - `js/admin.js`: `validateCustomerField()`, `validateCustomerForm()`, `validatePayAmount()`, `validatePayRef()`
   - `js/customer.js`: `validateHolidayForm()`, `validateQtyDates()`, `validateExtraMilkForm()`, `validateWeekProblemNote()`, `validateDisputeNote()`
2. **Arrays of Objects + Pure DOM Rendering (`createElement` / `appendChild` / `textContent`):**
   - `js/data.js`: `customers`, `deliveries`, `payments`, `disputes`, `bills`, `weeklyStatements`, `scheduleRules`, `auditLogs`
   - `js/admin.js`: `renderTodayDeliveries()`, `renderCustomers()`, `renderRequests()`, `renderBilling()`, `renderPayments()`, `renderDisputesAndAudit()`
   - `js/customer.js`: `renderRulesContainer()`, `renderCalendar()`, `renderBillsAndPassbook()`
3. **Add & Delete Items (In-Page Confirmation Modal, Empty States):**
   - `js/admin.js` + `js/data.js`: Add/Delete customers (`deleteCustomer()`), Add/Delete payments (`deletePayment()`, logged in `auditLogs`), `openConfirmModal()`
   - `js/customer.js` + `js/data.js`: Add/Delete holidays & quantity rules (`deleteScheduleRule()`), `openConfirmModal()`
4. **LocalStorage Persistence (`saveData` / `loadData`):**
   - `js/data.js`: `saveData(data)` and `loadData()` using `JSON.stringify` and `JSON.parse` inside `try/catch`
5. **Responsive at `400px`, `360px`, `320px`:**
   - `<meta name="viewport" content="width=device-width, initial-scale=1">` on all HTML pages
   - `css/tokens.css`: stacked card tables below `600px` (`td[data-label]`), `44–48px` tap targets, `16px` input font size, `overflow-x: clip`
   - `css/index.css`: 35vh cow & milk-can hero at top with frosted-glass bottom sheet on mobile, right-aligned frosted card on desktop over `assets/login-bg.png`

## Key Features Added & Cleaned Up

- **50 Seeded Households & 60-Day History (`js/data.js`):** Pre-loaded South Indian household dataset with holidays, overdue/partial balances, weekly locks, and schedule rules.
- **Shared Theme System (`css/theme.css` + `js/theme.js`):** Instant pre-paint inline theme script in every HTML `<head>` prevents flash of unstyled/wrong theme; supports `light` / `dark` `[data-theme]` variables, `prefers-color-scheme` default, and cross-tab `localStorage` (`milkmate_theme_v1`) synchronization.
- **iOS 26 Liquid Glass & Dairy Craft (`css/tokens.css`, `css/index.css`, `css/admin.css`, `css/customer.css`):** Restraint-based liquid glass applied to floating surfaces (login card/sheet, header bars, floating capsule bottom nav, sheets/modals, toasts, and assistant drawer) with `@supports not (backdrop-filter)` solid fallbacks.
- **Interactive Login (`index.html`, `js/auth.js`):** Farm hero (`assets/login-bg.png`) with slow Ken Burns drift, sun glow, subtle floating leaves, desktop mouse parallax, sliding glass Admin/Customer switch, floating labels, PIN visibility toggle, splash ripple, rising milk wipe transition, and `400px` bottom-sheet layout.
- **Admin Dashboard & Route Flow (`admin.html`, `js/admin.js`):** Collapsible dairy-green sidebar (converting to 5-item floating bottom bar + "More" sheet on mobile), 5 tappable counting stat cards, interactive pure-SVG Business Overview chart (Week/Month toggle + hover tooltip), Recent Activity feed, Top Customers bars, SVG route progress ring & filling milk can, and 50-home management with ageing indicators.
- **Customer Tally Book & Passbook (`customer.html`, `js/customer.js`):** Seasonal greeting, customer profile card with modal editor, visual quantity timeline strip, visual tap-start/tap-end holiday range picker with savings readout, tally-card calendar with suitcase & quantity markers, letterhead monthly bill with expandable day-by-day explanation & PDF print view, Weekly Statement Lock, multi-mode Payments Passbook (`MM-2026-XXXX` receipts + UPI QR), and cow-illustrated empty/success states.
- **Rule-Based MilkMate Assistant (`js/assistant.js`):** Floating chat drawer with quick-reply chips reading live arrays for both Customer and Admin.
## 🌐 Live Project

**Live Website:** https://flat-violet-dw5jzvgl.edgeone.dev/

## 📸 Screenshots & Dashboards

### Admin Dashboard
[Click here to view Admin Dashboard](PASTE_YOUR_ADMIN_LINK_HERE)

### Customer Dashboard
[Click here to view Customer Dashboard](PASTE_YOUR_CUSTOMER_LINK_HERE)
## 📸 Application Screenshots

### 1. Login Page

![MilkMate Login Page](screenshots/login-page.webp)

### 2. Admin Dashboard

The admin dashboard provides an overview of customers, daily deliveries, revenue, pending payments and business activity.

![MilkMate Admin Dashboard](screenshots/milkmate-admin-dashboard.webp)

### 3. Customer Dashboard – Holiday Management

Customers can request holidays, select date ranges and view their estimated savings.

![MilkMate Customer Dashboard](screenshots/milkmate-customer-dashboard.webp)

---

## 🌐 Live Demo

Experience MilkMate here:

🔗 https://flat-violet-dw5jzvgl.edgeone.dev/

## 🛠️ Technologies Used

- HTML5
- CSS3
- Vanilla JavaScript
- Browser LocalStorage

## 🚀 How to Run

1. Clone this repository.
2. Open the MilkMate folder in VS Code.
3. Open `index.html` in your browser.
4. Alternatively, use the VS Code Live Server extension.

## 👨‍💻 Developer

**Bala Raghava Sri**

GitHub: https://github.com/balaraghavasrigolagani