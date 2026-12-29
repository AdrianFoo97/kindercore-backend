# Subscriptions: selling KinderCore to other kindergarten owners — Requirements

> **Non-negotiables**
> - **A child's safety never depends on a payment.** Children's records, attendance and reporting an incident are in the core
>   (proposed, Q2), and the core is never locked, in any state (BR-SUB-12, 13, 61).
> - **Core and data export are never locked**, not even when a customer owes money or has cancelled (user, 2026-12-14). A
>   customer's data is never held back to collect a debt.
> - **Missed payment:** 14 days of grace, then paid modules become **read-only** (user, 2026-12-14). Never deleted, never hidden.
> - **Leaving:** the customer is offered an export; their data is **deleted 90 days** after the cancellation date (user, 2026-12-14).
> - **A module that isn't paid for is never hidden.** It shows as locked, with the reason and a way to ask for an upgrade (house rule).
> - **Only the vendor changes what a kindergarten pays for**, never the school's own SUPERADMIN. A school's admin can't give
>   anyone a module the kindergarten hasn't paid for.
> - **No self-service sign-up and no free trial** (user, 2026-12-14). The vendor sets up every customer after a sales chat.
> - **The customer controls its children's and staff's data. The vendor only processes it** (PDPA ⚠). Vendor staff don't see
>   a school's data unless the school gives permission.
> - Prices in this document are **estimates** until the user confirms them (§6.3).

- **Status:** **Draft — parked** (user 2026-12-14: "no need to care about the billing first, i just want to ensure the
  current architecture is able to monetize in the future, currently it's for my own use only"). For own use only for now;
  keep the architecture sellable. The rules below are unchanged and are not to be built yet. The open questions in §12 stay
  open until the work is picked up again. The packaging, pricing and payment rules are the BA's proposal, as the user asked
  ("How would you design? I have no idea yet"; "How it should be"). Hosting and the technical design belong to the architect.
- **Owner (business):** the vendor (the user, as KinderCore's owner)
- **Last updated:** 2026-12-14
- **Related:** `branches.md` (a branch), `DOMAIN.md` §2, 5, `GLOSSARY.md`; ADR 0002 (access roles: modules and functions),
  ADR 0008 (one AI layer, with a monthly limit), ADR 0034 (Plan the timetable moved out of Tools); backlog FB-38.

## 1. Business context and goal
The user wants to **sell KinderCore as a subscription to other kindergarten owners in Malaysia, priced by module**, to bring
in income. Today the app runs **one school per deployment**. That school may have several branches. Its admin gives modules and
functions to people through access roles.

What the user has decided so far (2026-12-14):

| Topic | Decision |
|---|---|
| Customers | Other kindergarten owners, not only the user's own school. **One owner may own several kindergartens.** |
| How many | Unknown. It must scale. |
| Sign-up | The vendor sets each customer up after a sales chat. No self-service sign-up for now. |
| Free trial | None. |
| Packaging and pricing | Left to the BA to propose. |
| Payment | Left to the BA to propose the business side. The architect does the technical side. |
| Missed payment | 14 days of grace, then paid modules are read-only. Core and data export never lock. |
| A customer leaves | They're offered an export. Their data is deleted 90 days later. |
| Hosting | The architect designs it. Not covered here. |

**What the market values (BA's knowledge, to check with real owners).** Malaysian tadika and taska owners mostly pay for four
things. First, **collecting fees from parents and talking to them** (most centres run on WhatsApp and spreadsheets today).
Second, **attendance and child safety**. Third, **filling seats for the January intake**. Fourth, **getting staff paid
correctly** (EPF, SOCSO, EIS, PCB), often through separate payroll software or an accountant. KinderCore is strong where
those tools are weak: **running the staff and the school**. That covers staff records, appraisals and the Talent matrix,
how-to guides, the timetable planner, school events, the noticeboard and the staff app, profit sharing, and operating costs
with AI P&L reading. KinderCore has **no parent app, no parent fee billing and no KSPK progress reports** today. Buyers may
expect them. The sales message should be "run your staff and your school", not "a parent app" (risk R1, §12).

**How we'll know it works:**
- A new customer is set up and live within 1 working day of the sales chat, with no developer involved.
- Invoices, receipts, reminders and the move to read-only happen on their own. The vendor's only routine billing job is
  recording bank transfers.
- No customer ever loses access to children's records, attendance or their export because of a payment.
- Monthly recurring revenue, overdue customers and cancellations (with reasons) can be read at any time (§9).

### 1.1 The words (also in `GLOSSARY.md`)
| Word | Meaning |
|---|---|
| **Vendor** | The business that sells KinderCore and runs it for customers (the user's company). |
| **Account** (customer account) | One customer of the vendor: an owner, the terms they agreed, how they pay and their invoices. It holds one or more kindergartens. |
| **Account owner** | The one person who signed up the account and is billed. They may name billing contacts. |
| **Kindergarten** | One school business under an account: a tadika, a taska or both. It has its own staff, children, packages, school-wide lists, reporting line, P&L, profit-sharing pool, access roles and settings, exactly what one deployment holds today. Nothing is shared between two kindergartens. |
| **Branch** | One location of a kindergarten (unchanged: `GLOSSARY.md`, `branches.md`). Branches of one kindergarten share its staff, lists, packages and pool. |
| **Plan** | What a kindergarten pays for: the core, its add-ons, its children band, monthly or yearly, and any discount. Each kindergarten has its own plan. |
| **Core** | What every kindergarten always has, and what is never locked (§6.1). |
| **Add-on** | Something bought on top of the core. Usually a module (Marketing, HR, Operation, Finance & Analysis). Also AI top-ups. |
| **Entitlement** | What a kindergarten may use right now, worked out from its plan and its state. For example: "HR: full", "Marketing: read-only", "Operation: locked". Access roles work inside entitlements, never beyond them. |
| **Children band** | The size step a kindergarten's price is set by, from its number of active children (§6.2). |

**Several kindergartens under one owner: separate kindergartens or one kindergarten with branches?**
Recommendation (Q1): **both are allowed. The test is whether the locations are one business or separate businesses.**

| The owner's locations share… | Set up as | Why |
|---|---|---|
| one brand, one fee list (packages), staff who move between them, one P&L and one profit-sharing pool | **one kindergarten with branches** | KinderCore already keeps subjects, classes, packages, the reporting line, staff and the profit pool school-wide (`DOMAIN.md` §8, 2026-11-30). Splitting them would stop staff working at two locations and would split the pool. |
| a separate company or SSM registration, a separate brand, or separate fees, staff or books | **separate kindergartens under one account** | Each needs its own staff list, P&L, pool and invoices addressed to its own company (a company can only claim its own invoices as expenses ⚠). Nothing should leak between them. |

Each premise is registered on its own with KPM (tadika) or JKM (taska) ⚠. Registration doesn't decide the set-up, because a
group of registered premises run as one business is still one kindergarten with branches. The vendor and owner choose at
set-up. Changing it later (merging two kindergartens, or splitting a branch out) is hard and is left out (§11).
**This keeps the architect's words "account → kindergartens → branches" unchanged.**

## 2. Actors
| Actor | What they do here |
|---|---|
| **Vendor staff** (a vendor access role, outside any kindergarten) | Sets up accounts, kindergartens and what each pays for. Gives discounts, records bank-transfer payments, extends grace, cancels and reactivates. Sees invoices, AI usage and upgrade requests. Never sees a school's children or staff data without the school's permission (BR-SUB-80). |
| **Account owner** (one person per account) | Is billed and agrees the terms. Sees what every kindergarten in the account pays for, and its invoices, receipts and payment method. Asks for upgrades. Asks for exports, cancellation and deletion. Is the top admin of every kindergarten in the account (Q5). |
| **Billing contact** (optional, named by the owner) | Gets invoices and reminders, pays them and sees billing. Nothing else. |
| **Kindergarten admin** (the school's SUPERADMIN or ADMIN) | Runs the school as today. Sees what's included and the AI usage, read-only. Gives modules only within what's paid for. Asks for upgrades and an export (Q11). Sees no amounts, invoices or how to pay (Q13). In Read-only, sees which add-ons are read-only and the account owner to contact (BR-SUB-69). |
| **Staff member** (any signed-in person with no admin rights) | Uses what their access roles give, within what's paid for. Sees a locked module only if their roles include it, and can ask their admin for it. Never sees prices or billing messages. |

The vendor's own school is a customer like any other: "customer number 1" (§5, UC-SUB-13).

## 3. Scope
**In:**
- the words: vendor, account, kindergarten, branch, plan, core, add-on, entitlement (§1.1, `GLOSSARY.md`);
- packaging (core and add-ons), the pricing model and indicative prices;
- the business side of payment: methods, invoices and receipts, billing periods, proration, upgrades, downgrades,
  cancellation, discounts, SST and e-invoicing (as things to check);
- the lifecycle: set-up, active, overdue, read-only, cancelled, deleted, reactivated, and what each person sees in each state;
- AI usage allowances and top-ups;
- PDPA: who controls and who processes the data, the vendor's duties, export, retention and deletion;
- moving the user's own school onto the same setup as customer number 1.

**Out / later:**
- self-service sign-up, online purchase of modules and free trials (user, 2026-12-14);
- hosting, tenancy design, payment-gateway choice and data separation between customers (architect);
- a parent app, parent fee billing and KSPK progress reports (new products, risk R1);
- reports across an account's kindergartens (group reports), moving a child or staff member between kindergartens, and moving a
  kindergarten to another account (when a school is sold). Edge cases §11, later items;
- resellers, franchise pricing and referral rewards;
- service levels (uptime promises, service credits). The user should decide these before the first paying customer signs (Q19).

## 4. User stories
- As the **vendor**, I want to set up a customer with exactly what they bought, after a sales chat, so that each school pays for
  what it uses and nothing more.
- As the **vendor**, I want invoices, receipts, reminders and the move to read-only to happen on their own, so that more
  customers don't mean more routine work.
- As an **account owner** with several schools, I want one sign-in and one place to see what each school pays, so that I can
  run them together while keeping each school's data apart.
- As an **account owner**, I want to see a locked module and ask for it, so that I know what more KinderCore can do.
- As a **kindergarten admin**, I want to give access only within what we pay for, so that nobody is promised a module we
  don't have.
- As a **staff member**, I want children's records, attendance and incident reporting to work whatever the school owes, so that
  children stay safe.
- As an **account owner** who is leaving, I want a full export of my school's data, so that I keep the records I must keep and
  can move to another system.

## 5. Use cases

### UC-SUB-1 Set up a new customer after a sales chat
Actor: vendor staff · Preconditions: the sales chat agreed the kindergartens, add-ons, band, term and go-live date.
1. Vendor staff add the account: owner's name, email and phone; billing company details (legal name, SSM number, tax
   identification number (TIN), SST number if any, address) (BR-SUB-45); billing contacts.
2. They add each kindergarten (name, its billing company if different) and its plan: add-ons, children band, monthly or yearly,
   any discount with a reason and an end date, go-live date.
3. The system issues the first invoice (BR-SUB-46, 48), and sends the owner an invitation to sign in.
4. The owner and vendor staff set up the kindergarten: branches, users, data import (staff, children, leads). While it's in
   **Set-up**, only the owner and the people they invite sign in (BR-SUB-59).
5. When the first invoice is paid, the kindergarten becomes **Active** on the go-live date (Q9).
- *Alt 4a:* the customer pays by bank transfer and the transfer hasn't cleared. Vendor staff may make it Active by hand, with
  a reason, which is recorded (BR-SUB-60).
- *Result:* an account with its kindergartens and plans, an invoice, and an owner who can sign in.

### UC-SUB-2 Add another kindergarten to an account
Actor: vendor staff, at the owner's request. As UC-SUB-1 steps 2–5. Its first invoice is prorated to the end of the account's
billing period, so all the account's kindergartens bill on the same day (BR-SUB-52).

### UC-SUB-3 Change what a kindergarten pays for
Actor: vendor staff, after the owner asks (an upgrade request or a chat).
1. Vendor staff add or remove an add-on, or change the band or the term.
2. **Adding:** the add-on is usable at once, and the prorated charge is invoiced (BR-SUB-53).
3. **Removing:** the add-on stays until the end of the paid period, then locks. No refund (BR-SUB-54). Its data is kept and
   is in the export (BR-SUB-66).
4. The owner is told what changed and what it costs.
- *Alt:* an access role holds a module that is now locked. The role keeps its tick, which does nothing while the module is
  unpaid and works again if it's bought again (BR-SUB-29).

### UC-SUB-4 Pay an invoice
Actor: account owner or billing contact.
- *Auto-charge* (card, or a direct-debit mandate): charged on the due date. Receipt sent (BR-SUB-49).
- *Pay online* (FPX, DuitNow, card) from the invoice link or the Subscription page. Receipt sent at once.
- *Bank transfer:* the payer transfers with the invoice number as reference. Vendor staff record it, and a receipt is sent.
- *Error:* an auto-charge fails. The owner and billing contacts are told, with a link to pay another way. The invoice is overdue
  from its due date (BR-SUB-62).

### UC-SUB-5 A payment is missed: grace, read-only, back to active
1. **The 14 days of grace, starting on the due date (Overdue from the day after it):** everything works. The owner and billing contacts see a banner with the date paid
   modules will become read-only, and get reminders (§9). School admins and staff see nothing yet (BR-SUB-63).
2. **From the day after the grace ends (Read-only; due 1 March → from 15 March):** paid modules can be opened and read, but nothing in them can be saved. Core and export work in
   full (BR-SUB-64, 65). School admins see which add-ons are read-only and the account owner to contact. Other staff see
   "Read-only for now. Ask your admin" (BR-SUB-69). The appraisal scheduler pauses (BR-SUB-89).
3. **Payment received:** the kindergarten is Active again at once, with nothing lost (BR-SUB-70).
- *Alt:* the vendor extends the grace for a customer, with a reason and a new date, which is recorded (BR-SUB-67).
- *Alt:* still unpaid 60 days after the due date. The vendor may cancel, after 14 days' written notice (Q12, BR-SUB-68).

### UC-SUB-6 Ask for an upgrade from a locked module
1. Someone opens a locked module (menu, page or Settings → Access roles).
2. They see a lock, "Not in your plan", what the module does, and:
   - an **admin or the owner:** **Ask for an upgrade.** This records a request to the vendor (who, which kindergarten, which
     add-on, an optional note). The vendor is told, and the owner too if someone else asked (BR-SUB-31);
   - **anyone else:** **Ask my admin**, which sends the kindergarten's admins an in-app notification (BR-SUB-32).
3. The vendor follows up with a sales chat (UC-SUB-3). Nothing is bought in the app.

### UC-SUB-7 An admin gives access within the plan
In Settings → Access roles and on a person's access, every module is listed. Unpaid ones are shown locked and can't be ticked,
with "Not in your plan" and **Ask for an upgrade** (BR-SUB-28). Functions inside an unpaid module are locked the same way.

### UC-SUB-8 Export a kindergarten's data
Actor: account owner, or a kindergarten SUPERADMIN (Q11). Available in **every** state, including Read-only and Cancelled.
1. They ask for an export, and sign in again to confirm (BR-SUB-79).
2. The system prepares the whole kindergarten's data: spreadsheets by area, plus the uploaded files. They're told when it's ready.
3. They download it from a link that works for a limited time. The export is logged (who, when) (BR-SUB-79).

### UC-SUB-9 Cancel and leave
Actor: account owner (in writing, or through vendor staff).
1. The owner gives notice. Vendor staff record the cancellation date, the day after the paid period ends (BR-SUB-55), and a reason
   from a list (price, missing feature, closed or sold the school, moved to another system, other).
2. Until the cancellation date everything works as paid for.
3. **From the cancellation date (Cancelled):** staff can't sign in. The owner and SUPERADMINs can sign in read-only and export
   (BR-SUB-72). The deletion date (cancellation date + 90 days) is shown on every screen they see.
4. Reminders go out 30, 7 and 1 days before deletion (§9).
5. **On the deletion date:** the kindergarten's data and files are deleted (BR-SUB-74). The owner is told. A deletion record is kept.
- *Alt:* the owner asks in writing to delete sooner. Vendor staff confirm an export was offered, then delete (BR-SUB-75).
- *Alt:* money is still owed. The export is still offered. The debt is followed up separately (BR-SUB-71).

### UC-SUB-10 Come back
- **Within the 90 days:** vendor staff reactivate after a new sales chat and the first new invoice is paid. Everything is as it
  was (BR-SUB-73).
- **After deletion:** a new set-up (UC-SUB-1). There's no data to bring back, except what the customer imports from their export.

### UC-SUB-11 Use AI within the allowance, and top up
1. An AI feature (e.g. reading a P&L) is used. One use is counted against the kindergarten's monthly allowance (BR-SUB-40).
2. When the allowance is used up, AI buttons say "This month's AI uses are used up. They reset on 1 〈month〉." The way that
   doesn't use AI still works (e.g. entering the P&L by hand).
3. An admin may ask for a top-up (like an upgrade request). Vendor staff add it, and it's invoiced (BR-SUB-42).

### UC-SUB-12 Vendor support looks at a school's data
1. A kindergarten admin or the owner gives vendor support permission, for a stated reason and for a limited time (24 hours to
   start, Q16).
2. Vendor staff can see that kindergarten's screens read-only for that time. Every screen they open is logged and the
   kindergarten's admins can read the log (BR-SUB-80, 81).
3. The permission ends by itself, or earlier if the admin withdraws it.

### UC-SUB-13 The user's own school becomes customer number 1
1. Today's school is set up as account 1, with its kindergarten and its branches, on the same lifecycle and the same rules as
   every customer (BR-SUB-85).
2. Its plan has every add-on, with a 100% "house" discount, so its invoices show RM0 and it never goes overdue (Q17).
3. The user has **two separate sign-ins**: a vendor sign-in, and their school sign-in. The school's own SUPERADMINs can't change
   the plan (BR-SUB-27, 86).
4. The vendor-only pages that sit in the school's app today (Admin → Backend Architecture, Database Design, Test Catalog, the
   Settings test tools) move to the vendor's side and are never shown to a kindergarten (BR-SUB-87).

## 6. Packaging, pricing and business rules

### 6.1 What's in the core and what's an add-on (proposal, Q2 to Q4)
| Sold as | Modules today | What's in it | Why |
|---|---|---|---|
| **Core** (always included, never locked) | Settings, users, access roles; **STUDENTS**; plus parts of other modules (below) | Company, branches, positions, departments, org structure, users and access roles, year rollover. **Children:** records, enrolment and packages, attendance (RFID reader), student onboarding. **Report an incident** (already open to every signed-in person today). A basic **staff list** (name, contact, position, branches, reporting line) and the staff app's Home. **Help & feedback** to the vendor (today's bug reports and feature requests). **Data export.** | Child safety comes first. A school must always be able to see who its children are, who's in, and report an incident. Every other module refers to children and staff. Children are also what the price is counted by (§6.2). |
| **Marketing** add-on | MARKETING, plus the enquiry form and WhatsApp / message templates from TOOLS | Leads, campaigns, the enquiry form and form links, WhatsApp templates, AI message writing | Filling seats for the January intake. Most valuable from September to January. |
| **HR** add-on | HR, plus the job application form from TOOLS | Full staff records, pay and allowances, Seniority wages, recruitment, new staff and onboarding, appraisals, practice observations, career missions, points and rewards, staff notices, promotion set-aside | Retention is ECE's biggest people problem (`DOMAIN.md` §4). This is KinderCore's richest module. |
| **Operation** add-on | OPERATION | How-to guides (with AI posters), the incident log for managers, facility issues, the shopping list, school events, the **timetable planner**, the staff app's Timetable, Notices and Guides *(note 2026-12-29: reading guides is now open to every staff member whatever their access role, ADR 0068; whether a school without the Operation add-on still gets Guides is to decide when subscriptions resume)* | Daily running of the school, and the most visible to staff. |
| **Finance & Analysis** add-on | FINANCE + ANALYSIS | Operating costs with AI P&L import; reports (sales and marketing, revenue, staff cost, operating cost, finance); profit sharing and annual bonus; the Talent matrix | The owner's view of the money. The reports need the finance data, so the two are sold together. |
| **Not sold** | TOOLS | Split up: forms and templates go with Marketing and HR (above); bug reports and feature requests go to the core as Help & feedback | Tools is a toolbox, not something a school buys. |

- **Nothing smaller than a module is sold to start with**, the Planner included (Q4). It keeps the price list short and the
  sales chat simple. Small single-branch tadika rarely need the Planner, so Operation's price for small schools is kept low.
  A function-level add-on can be added later if owners ask (the entitlement can name a function, BR-SUB-21).
- **A report needs its source.** An Analysis report that reads a module the kindergarten hasn't paid for (e.g. sales and
  marketing without Marketing) is shown locked, with the reason (BR-SUB-24). The Talent matrix needs HR.

### 6.2 What the price grows with (proposal, Q6)
| Option | For | Against |
|---|---|---|
| Per branch | Simple to understand | A 40-child branch pays the same as a 250-child one. Small schools are priced out. |
| **Per active child, in bands (recommended)** | Follows the school's income: every child brings fees. Owners already think in children. The count is in the core, so it's always known. | The count moves (the January intake). Bands smooth this. |
| Per staff member (seat) | Follows HR value | **Discourages giving every staff member a sign-in**, so staff miss notices, guides and incident reporting. That is bad for children's safety. |
| Fixed plans (Starter / Growth / Pro) | Simple | The user wants pricing by module. |

**Recommended: a price per kindergarten for the core and for each add-on, set by its children band. Branches and staff are
unlimited.** A child counts if they're enrolled, their start date has come and they haven't withdrawn. Children enrolled for
next year count from their start date (BR-SUB-35).

| Children band (active children in the kindergarten, all branches) | Small | Medium | Large | Group |
|---|---|---|---|---|
| Active children | up to 60 | 61 to 150 | 151 to 300 | over 300 |

### 6.3 Indicative prices (ESTIMATES: the user must confirm, Q7)
RM per kindergarten per month, **before SST**, billed monthly.

| | Small | Medium | Large | Group |
|---|---|---|---|---|
| Core | 99 | 149 | 229 | quoted |
| Marketing | 39 | 59 | 89 | quoted |
| HR | 69 | 99 | 149 | quoted |
| Operation | 49 | 79 | 119 | quoted |
| Finance & Analysis | 49 | 79 | 119 | quoted |
| **Everything** (core + all four, about 20% off) | **245** | **369** | **559** | quoted |
| Everything, per child at the top of the band | about RM4.10 | about RM2.50 | about RM1.90 | |

- **Yearly:** pay for 10 months, get 12 (about 17% off), paid in advance.
- **Set-up fee:** RM500 once, covering the import of staff, children and leads from spreadsheets and one training session.
  The vendor may waive it.
- **A sense check:** a 60-child tadika charging about RM400 a month ⚠ earns about RM24,000 a month. "Everything" at RM245 is about 1%
  of that. Owners who run on WhatsApp and spreadsheets today will compare against RM0, so the core must be cheap.
- **Check before quoting (no web access here):** what Malaysian centres pay today for parent-app and childcare-management
  systems (e.g. Little Lives and similar products sold in Malaysia), and for HR and payroll software. Also check what 3 to 5 owners
  would pay for the add-ons. And check the vendor's real costs per kindergarten: hosting, AI per use (from the AI request log),
  payment-gateway fees (about 1.5% to 3% per card or FPX payment ⚠), and support time.

### 6.4 AI (proposal, Q8)
- Each kindergarten with at least one add-on gets **50 AI uses a month** (estimate). Drawing a poster counts as 5 uses, because
  image AI costs more. Unused uses don't carry over.
- **Top-up:** 100 more uses for RM20 (estimate), for the current month.
- **No surprise bills.** When the allowance runs out, AI stops until the next month or a top-up. The non-AI way still works.
- An AI feature only works when its module is paid for (P&L reading with Finance & Analysis, message writing with Marketing,
  posters with Operation, career-mission reading with HR).
- The vendor's own AI keys are used. Kindergartens don't enter their own (Q8).

### 6.5 Payment, the business side (proposal, Q9, Q10)
| Topic | Proposal |
|---|---|
| **Methods** | **Monthly:** auto-charge to a card, or a direct-debit mandate (FPX Direct Debit / DuitNow AutoDebit ⚠, check with the gateway). **Yearly or by invoice:** FPX online banking, DuitNow, card, or bank transfer against the invoice. Cheques and cash: no. The gateway is the architect's choice. |
| **Billing period** | Calendar months, billed in advance on the 1st, Malaysia time. Yearly: 12 months from the go-live month. All of an account's kindergartens bill on the same day. |
| **Due date** | The first day of the period it covers. Invoices for bank transfer go out 14 days before, so there's time to pay. |
| **Invoice** | One per kindergarten per period, addressed to that kindergarten's billing company. Each add-on, the band, any discount and SST on its own line. Numbered in order and never changed or deleted. A mistake is fixed with a credit note (BR-SUB-47). |
| **Receipt** | Sent by itself when a payment is received or recorded. |
| **Adding mid-period** | Usable at once. Charged by the day for the rest of the period: monthly on the next invoice, yearly on its own invoice now. |
| **Removing mid-period** | Stays until the end of the paid period, then locks. No refund. |
| **Band change** | Monthly: the band is set from the count on the invoice date. Yearly: fixed for the term and reset at renewal. |
| **Monthly to yearly** | From the next period. **Yearly to monthly:** at renewal. |
| **Cancellation** | Monthly: at the end of the current month. Yearly: at the end of the term, with no refund for unused months. |
| **Refunds** | Only for the vendor's own mistake, or if the vendor stops the service. |
| **Price changes** | 30 days' written notice. A yearly price is fixed for its term. |
| **Late fees** | None. They hurt the relationship more than they bring in. |
| **Discounts** | Vendor staff only: a % or RM amount per kindergarten, with a reason and an end date, shown on the invoice. |
| **SST** ⚠ | IT and digital services are believed to be a taxable service at 8% (from March 2024), and service tax registration is believed to be needed once taxable services pass RM500,000 in 12 months (Royal Malaysian Customs Department, JKDM). **Confirm with an accountant** whether and when the vendor must register, and how SST shows on invoices. This is not legal advice. |
| **e-Invoicing (LHDN MyInvois)** ⚠ | Being phased in by annual turnover, with an exemption for small businesses. The thresholds and dates have changed more than once. **Confirm with an accountant** when the vendor must issue e-invoices, and what buyer details each invoice needs (TIN, SSM number, address). This is not legal advice. The billing details in UC-SUB-1 are collected from day one, so this is ready. |
| **Keeping billing records** ⚠ | Invoices, receipts and credit notes kept 7 years (Income Tax Act 1967, LHDN record-keeping. To confirm). They're the vendor's own records, kept after a customer's data is deleted. |

**The rules.** Sources: **User** = the user's decision (2026-12-14). **Proposal** = the BA's proposal at the user's request, waiting for the
user (the Q it belongs to). **As built** = what the app does today. **Law / practice** = named, ⚠ to confirm.

### 6.6 Accounts, kindergartens, branches
| ID | Rule | Source |
|---|---|---|
| BR-SUB-1 | A customer is an **account**, with exactly one account owner. An account holds one or more kindergartens. | User (one owner, several kindergartens) |
| BR-SUB-2 | A **kindergarten** holds everything one deployment holds today: staff, children, packages, lists, reporting line, access roles, settings, P&L and pools. **Nothing is shared or visible between two kindergartens**, even in the same account. | Proposal, Q1 |
| BR-SUB-3 | A kindergarten has one or more **branches**, unlimited in number at no extra charge. | Proposal, Q6; As built (branches) |
| BR-SUB-4 | Locations run as one business (shared brand, fees, staff, books) are set up as **branches of one kindergarten**. Separate businesses (separate company or SSM registration, brand, fees, staff or books) are **separate kindergartens**. Vendor staff and the owner decide at set-up. | Proposal, Q1 |
| BR-SUB-5 | Each kindergarten has its own **plan** and its own **billing company** (by default the account's), and gets its own invoices. | Proposal, Q1, Q10 |
| BR-SUB-6 | One person may sign in to several kindergartens of the same account with one sign-in and switch between them. Their staff record, roles and data are separate in each. Until that is built (ADR 0035 step 7), it's one sign-in per kindergarten. | Proposal, Q5 |
| BR-SUB-7 | The account owner is the top admin (SUPERADMIN) of every kindergarten in their account. | Proposal, Q5 |
| BR-SUB-8 | Only vendor staff add accounts and kindergartens. There's no self-service sign-up. | User |
| BR-SUB-9 | The account owner changes only on the owner's written request (or, if the owner can't act, the billing company's written instruction), carried out by vendor staff and recorded. | Proposal, edge case §11 |

### 6.7 Packaging and entitlements
| ID | Rule | Source |
|---|---|---|
| BR-SUB-10 | Every kindergarten always has the **core** (§6.1). It can't be removed from a plan. | Proposal, Q2 |
| BR-SUB-11 | The add-ons are **Marketing, HR, Operation, and Finance & Analysis**. An add-on unlocks one or more modules and their functions. | Proposal, Q3 |
| BR-SUB-12 | **The core is never locked or read-only, in any state before deletion**, except that staff can't sign in once a kindergarten is Cancelled (BR-SUB-72). | User (core never locked); Proposal (contents) |
| BR-SUB-13 | **Child-safety floor:** children's records, attendance (including the RFID reader) and reporting an incident always work, whatever is paid for and whatever the state, while staff can sign in. | Proposal, Q2 (child safety first, `DOMAIN.md` §7) |
| BR-SUB-14 | Tools is not sold. Its forms and templates belong to the add-on they serve (enquiry form and WhatsApp templates to Marketing, job application form to HR). Bug reports and feature requests become Help & feedback in the core. | Proposal, Q3 |
| BR-SUB-15 | Vendor-only areas (architecture, database design, test catalog, test tools, the support inbox) are never part of a kindergarten's app. | Proposal, Q17 |
| BR-SUB-16 | Every kindergarten has, for each add-on, an **entitlement** of **full**, **read-only** or **locked**, worked out from its plan and its state. | Proposal |
| BR-SUB-17 | Full: the add-on works as today. Read-only: its pages open and show data, but nothing can be added, changed, deleted, published or sent. Locked: its pages and data aren't shown, and the lock screen (BR-SUB-30) is. | User (read-only); Proposal (locked) |
| BR-SUB-18 | Every action is checked against the entitlement by the server, not only hidden on the screen. | Proposal; ADR 0002 practice |
| BR-SUB-19 | What a person may do = what their access roles allow **and** what the kindergarten's entitlement allows. The entitlement is never widened by a role. | User (admin can't give unpaid modules) |
| BR-SUB-20 | Sensitive reads in a read-only add-on (pay, finance, appraisals, applicants) are still logged as today. | As built (`SECURITY.md`) |
| BR-SUB-21 | An entitlement names a module or a single function, so something smaller than a module can be sold later. None is sold at the start. | Proposal, Q4 |
| BR-SUB-22 | An AI feature works only when the add-on it belongs to is **full**. | Proposal, Q8 |
| BR-SUB-23 | A page that needs two add-ons works only when both are paid for. Otherwise it's locked and names the missing one. | Proposal |
| BR-SUB-24 | An Analysis report that reads data from an add-on the kindergarten doesn't have is locked, naming that add-on. The Talent matrix needs HR. | Proposal |

### 6.8 Who changes what's paid for; locked modules shown, never hidden
| ID | Rule | Source |
|---|---|---|
| BR-SUB-25 | Only **vendor staff** change a kindergarten's plan: add-ons, band, term, discount, AI top-ups. | User |
| BR-SUB-26 | The account owner and kindergarten admins see their plan read-only on a **Subscription** page in Settings. | Proposal |
| BR-SUB-27 | **No one in a kindergarten, its SUPERADMIN included, can change its plan or entitlements.** | User |
| BR-SUB-28 | In Settings → Access roles and a person's access, every module and function is listed. Those not paid for are **shown locked**, can't be ticked, and say "Not in your plan" with **Ask for an upgrade**. | User (admin can't give unpaid modules; house rule) |
| BR-SUB-29 | A role that already holds a module which becomes locked keeps it. It does nothing while locked, works again if the module is paid for again, and shows "Not in your plan" beside it. | Proposal |
| BR-SUB-30 | **A module that isn't paid for is never hidden.** Its menu and pages show a lock, "Not in your plan", one line on what it does, and a way to ask for it. This applies to admins, the owner, and anyone whose roles include the module. People whose roles don't include it see what they see today. | User (house rule) |
| BR-SUB-31 | **Ask for an upgrade** (admins and the owner) records a request to the vendor: who, which kindergarten, which add-on, when, an optional note. Vendor staff are told. The owner is told if someone else asked. Nothing is bought or charged by asking. | User (house rule); Proposal (details) |
| BR-SUB-32 | **Ask my admin** (anyone else) sends the kindergarten's admins an in-app notification, at most once per person per add-on every 30 days. | Proposal |
| BR-SUB-33 | Only the account owner and billing contacts see prices, invoices, amounts owed, overdue notices and how to pay. School admins (unless they are the owner or a billing contact) and staff never see them. | Proposal, Q13 (user asked by the main session; answer pending) |

### 6.9 Pricing
| ID | Rule | Source |
|---|---|---|
| BR-SUB-34 | A kindergarten's price for the core and each add-on is set by its **children band** (§6.2). | Proposal, Q6 |
| BR-SUB-35 | An **active child** is enrolled, has reached their start date and hasn't withdrawn. The count covers all the kindergarten's branches and is taken on the invoice date. | Proposal, Q6 |
| BR-SUB-36 | Branches, staff and sign-ins are **unlimited**. The price never depends on how many staff have a sign-in. | Proposal, Q6 (safety: every staff member should have the app) |
| BR-SUB-37 | Monthly: the band is set on each invoice date. Yearly: the band is fixed for the term and reset at renewal. A higher count is never charged backwards. | Proposal, Q9 |
| BR-SUB-38 | Prices are in RM, before SST, from the vendor's price list (§6.3, once confirmed). A kindergarten's price is fixed for a yearly term, and changes for monthly plans only after 30 days' written notice. | Proposal, Q7 |
| BR-SUB-88 | **A children band is a price step, never a cap.** Enrolling or reactivating a child, or adding a branch, is never refused because of the plan. Going over a band changes the price from the next monthly invoice (yearly: at renewal). | Proposal, Q6 (child safety: a child at school must have a record; parent relationship) |
| BR-SUB-39 | A discount is set only by vendor staff, per kindergarten, as a % or an RM amount, with a reason and an end date. It's shown on the invoice and recorded. | Proposal |

### 6.10 AI usage
| ID | Rule | Source |
|---|---|---|
| BR-SUB-40 | Each kindergarten has a **monthly AI allowance** (50 uses to start). A drawn image counts as 5. It resets on the 1st, Malaysia time, and nothing carries over. | Proposal, Q8 |
| BR-SUB-41 | When the allowance is used up, AI features stop until it resets or is topped up, with a message saying so and when it resets. Nothing is charged automatically. | Proposal, Q8 |
| BR-SUB-42 | A **top-up** (100 uses to start) is added by vendor staff, counts for the current month only, and is invoiced. | Proposal, Q8 |
| BR-SUB-43 | Admins and the owner see this month's AI uses and what's left on the Subscription page. | Proposal |
| BR-SUB-44 | AI runs on the vendor's keys. Kindergartens can't add AI provider keys or change the limit upwards. | Proposal, Q8 |

### 6.11 Invoices and payment
| ID | Rule | Source |
|---|---|---|
| BR-SUB-45 | Each billing company records: legal name, SSM (or business registration) number, tax identification number (TIN), SST number if any, address, and billing email. | Proposal; Law / practice: LHDN e-invoice buyer details ⚠ |
| BR-SUB-46 | An invoice is issued per kindergarten per billing period, and lists each item, the band, any discount and SST on its own line. | Proposal, Q10 |
| BR-SUB-47 | Invoice numbers run in order and are never reused. An issued invoice is never changed or deleted. It's corrected with a credit note. | Law / practice (accounting) ⚠ |
| BR-SUB-48 | Billing is in advance by calendar month (yearly: 12 months), in Malaysia time. An invoice is **due on the first day of the period it covers**. | Proposal, Q9 |
| BR-SUB-49 | A receipt is issued for every payment received or recorded, and sent to the owner and billing contacts. | Proposal |
| BR-SUB-50 | Accepted: auto-charge (card or direct-debit mandate) for monthly plans; FPX, DuitNow, card or bank transfer against an invoice. A bank transfer counts as paid when vendor staff record it. | Proposal, Q9 |
| BR-SUB-51 | A part payment leaves the invoice unpaid for the rest, and the kindergarten's state follows the oldest unpaid invoice. | Proposal |
| BR-SUB-52 | All of an account's kindergartens bill on the same day. A kindergarten added mid-period is charged by the day to that day. | Proposal |
| BR-SUB-53 | An add-on added mid-period is **usable at once** and charged by the day for the rest of the period (period price ÷ days in the period × days left, to the sen). | Proposal, Q10 |
| BR-SUB-54 | An add-on removed mid-period stays full until the end of the paid period, then locks. **No refund.** | Proposal, Q10 |
| BR-SUB-55 | A cancellation takes effect at the **end of the paid period** (the month, or the yearly term). The **cancellation date** is the first day after it. No refund for unused time, except for the vendor's own mistake or if the vendor stops the service. | Proposal, Q10 |
| BR-SUB-56 | A card chargeback or reversed payment makes that invoice unpaid again from its due date. | Proposal |
| BR-SUB-57 | No late-payment fees. | Proposal, Q10 |
| BR-SUB-58 | Invoices, receipts and credit notes are the vendor's records, kept 7 years ⚠ after the period they cover, including after the customer's data is deleted. | Law / practice: Income Tax Act 1967 record keeping ⚠ |

### 6.12 Lifecycle
States: **Set-up → Active → Overdue → Read-only → (Active again) …; Cancelled → Deleted.**

| ID | Rule | Source |
|---|---|---|
| BR-SUB-59 | **Set-up:** a new kindergarten before go-live. Only the owner and people they invite can sign in, to set up and import data. There's no trial. | User (no trial); Proposal, Q9 |
| BR-SUB-60 | A kindergarten becomes **Active** on its go-live date once its first invoice is paid. Vendor staff may make it Active earlier by hand, with a reason, which is recorded. | Proposal, Q9 |
| BR-SUB-61 | In **every** state before deletion, the core and the export work (for those who can sign in in that state). | User |
| BR-SUB-62 | An unpaid invoice's **14 days of grace** are the 14 days starting on its due date (due 1 March: 1 to 14 March). The kindergarten is **Overdue** from the day after the due date while the invoice is unpaid. | User (14 days' grace); Proposal (counting, matches ADR 0035) |
| BR-SUB-63 | **Overdue, within the grace:** everything works as paid for. The owner and billing contacts see a banner: what's unpaid, how to pay, and the date paid add-ons will become read-only. School admins and other staff see nothing. | User (grace); Proposal, Q13 (who sees it) |
| BR-SUB-64 | **Read-only:** from the day after the grace ends (due 1 March: from 15 March, 00:00 Malaysia time), every paid add-on is **read-only** (BR-SUB-17). | User |
| BR-SUB-65 | In Read-only, what was already set keeps running: a published timetable stays live, a scheduled one goes live, confirmed event reminders are sent, school news still appears. The **public enquiry, job application and new-staff (join) forms keep accepting** (the entries wait, read-only). The one exception is the appraisal scheduler (BR-SUB-89). | Proposal, Q14 |
| BR-SUB-66 | A **locked** add-on's data (removed or never bought) is kept unchanged while the kindergarten exists, and is always in the export. | Proposal |
| BR-SUB-67 | Vendor staff may move the read-only date later for one invoice, with a reason, which is recorded. Grace is counted in calendar days, public holidays included. | Proposal, Q12 |
| BR-SUB-68 | If an invoice is still unpaid **60 days** after its due date, vendor staff may cancel the kindergarten after giving the owner **14 days' written notice**. It never happens by itself. | Proposal, Q12 |
| BR-SUB-69 | In Read-only, a person trying to change something in a paid add-on is told it's read-only. The owner and billing contacts see why and how to pay. School admins see which add-ons are read-only and "Contact your account owner, ⟨name⟩", with no amount or payment details. Others see "Read-only for now. Ask your admin". | Proposal, Q13 |
| BR-SUB-89 | **The appraisal scheduler pauses in Read-only** (HR read-only): it creates no new appraisals, because nobody could fill them in. Appraisals made before stay as they are. When the kindergarten is Active again, the scheduler creates the **current** period's appraisals only. It never makes the missed periods by itself (HR may add one by hand). An appraisal whose deadline fell during Read-only isn't counted late against the staff member. | Proposal (raised by the architect, ADR 0035), with Q14 |
| BR-SUB-90 | A **new-staff (join) form** sent in Read-only waits for HR to be active again before it's approved. An admin can still add the person to the core staff list by hand, so they can sign in and work. | Proposal, Q14 |
| BR-SUB-91 | A problem on the vendor side never changes a kindergarten's state. The state follows the licence the kindergarten holds. A payment recorded during a vendor outage doesn't reach the licence until the vendor side is back, so **the vendor side alerts vendor staff 7 days before any read-only date of a kindergarten with nothing unpaid**, to issue its licence. | Proposal (with the architect, ADR 0035) |
| BR-SUB-70 | Once every overdue invoice is paid (or recorded), the kindergarten is **Active again at once**, with nothing lost. | Proposal |
| BR-SUB-71 | **A debt never holds back data.** The export works in Overdue, Read-only and Cancelled alike. A debt is followed up separately. | User (export never locked) |
| BR-SUB-72 | **Cancelled:** from the cancellation date, staff can't sign in. The owner and the kindergarten's SUPERADMINs can sign in, see everything read-only and export. The deletion date shows on every screen. Nothing runs on its own any more (reminders, scheduled timetables, attendance reader). | User (export, 90 days); Proposal (who signs in) |
| BR-SUB-73 | A Cancelled kindergarten can be **reactivated** by vendor staff within its 90 days, once its new first invoice is paid. Its data is as it was. | Proposal, Q15 |
| BR-SUB-74 | **90 days after the cancellation date**, all the kindergarten's data and uploaded files are deleted. Backups that hold it age out within the backup cycle (30 days in ADR 0035, so gone by day 120; Q16). A deletion record is kept: which kindergarten, when, who did it, and that an export was offered. No personal data is kept in it. | User (90 days); Proposal (record, backups) |
| BR-SUB-75 | On the owner's written request, a Cancelled kindergarten is deleted sooner, once vendor staff have confirmed an export was offered. | Proposal |
| BR-SUB-76 | A cancellation records a reason from a list (price, missing feature, closed or sold the school, moved to another system, other) and an optional note. | Proposal (for the vendor's reports) |
| BR-SUB-77 | When one kindergarten of an account is cancelled, the others carry on. The account is closed once its last kindergarten is deleted, but its invoices are kept (BR-SUB-58). | Proposal |

### 6.13 Export, privacy and vendor access
| ID | Rule | Source |
|---|---|---|
| BR-SUB-78 | The **export** holds all of a kindergarten's data in common spreadsheet files by area, plus its uploaded files, in a form another system can import. | User (export); Law / practice: PDPA data portability ⚠ |
| BR-SUB-79 | Only the account owner and the kindergarten's SUPERADMINs may export. They must sign in again to confirm. The download link works for a limited time (7 days to start). Every export is logged (who, when). | Proposal, Q11 |
| BR-SUB-80 | **Vendor staff never see a kindergarten's children or staff data**, except with permission given by its owner or a SUPERADMIN for a reason and a limited time (24 hours to start). That access is read-only and logged screen by screen. | Proposal, Q16; Law / practice: PDPA data processor ⚠ |
| BR-SUB-81 | The kindergarten's admins can read the log of vendor access to their kindergarten. | Proposal |
| BR-SUB-82 | Vendor staff see an account's billing details, plan, states, AI usage counts and upgrade requests, but none of its children or staff data. | Proposal |
| BR-SUB-83 | Children's names and other personal data are never sent to an AI provider unless a feature needs it and the customer agreed to it in the terms. | Proposal; Law / practice: PDPA ⚠ |
| BR-SUB-84 | The vendor tells a customer about a personal-data breach affecting them without delay (within 24 hours of knowing, to start), so the customer can meet its own duty to tell the Commissioner. | Proposal, Q16; Law / practice: PDPA (Amendment) Act 2024 ⚠ |

### 6.14 Customer number 1
| ID | Rule | Source |
|---|---|---|
| BR-SUB-85 | The user's own school is **account 1**, on the same plans, states and rules as every customer. There's no special path in the app. | Proposal, Q17 |
| BR-SUB-86 | The user signs in as vendor staff with a sign-in separate from their school sign-in. Their school's SUPERADMINs (the user included, when signed in to the school) can't change its plan. | User (only the vendor changes the plan) |
| BR-SUB-87 | The pages only the vendor needs (Admin → Backend Architecture, Database Design, Test Catalog, Settings test tools) are vendor-only, never in any kindergarten, account 1 included. | Proposal, Q17 |

## 7. Acceptance criteria
| ID | Given / When / Then | Rules |
|---|---|---|
| AC-SUB-1 | Given vendor staff, when they add an account with two kindergartens, then each kindergarten has its own plan, invoice and data, and nothing in one is visible from the other. | 1, 2, 5 |
| AC-SUB-2 | Given a kindergarten admin, when they look for a way to add a kindergarten, an account or an add-on, then there is none. | 8, 25, 27 |
| AC-SUB-3 | Given a person signed in to two kindergartens of one account, when they switch, then they see only the kindergarten they switched to, with that kindergarten's roles. | 6 |
| AC-SUB-4 | Given a kindergarten without HR, when anyone opens a staff record's pay, then the server refuses it, whatever their roles. | 18, 19 |
| AC-SUB-5 | Given a kindergarten with only the core, when a staff member reports an incident, records attendance or opens a child's record, then it works. | 10, 12, 13 |
| AC-SUB-6 | Given a kindergarten in Read-only, when the RFID reader records a child's arrival, then it's saved. | 13, 61 |
| AC-SUB-7 | Given a kindergarten without Marketing, when its admin opens Settings → Access roles, then Marketing is shown with a lock and "Not in your plan", can't be ticked, and offers Ask for an upgrade. | 28, 30 |
| AC-SUB-8 | Given a SUPERADMIN, when they try to change the plan through any screen or request, then it's refused. | 25, 27 |
| AC-SUB-9 | Given a role with Operation, when Operation is removed from the plan and the period ends, then the role still shows Operation marked "Not in your plan", its holders see Operation locked, and when Operation is bought again it works without changing the role. | 29, 54 |
| AC-SUB-10 | Given an admin on a locked module, when they press Ask for an upgrade with a note, then a request is recorded, vendor staff are told, the owner is told, and nothing is charged. | 31 |
| AC-SUB-11 | Given a staff member (not an admin) whose role includes a locked module, when they press Ask my admin twice within 30 days, then the admins are notified once. | 30, 32 |
| AC-SUB-12 | Given a staff member with no admin rights, in any state, then they never see a price, an invoice or a payment message. | 33, 63, 69 |
| AC-SUB-13 | Given, on the invoice date, 61 children who are enrolled, have started and haven't withdrawn, plus 2 enrolled who start next month and 1 who withdrew, when a monthly invoice is issued, then 61 are counted and the Medium band is used. | 34, 35, 37 |
| AC-SUB-14 | Given a yearly plan set at Small, when the count rises to 70 mid-term, then no extra charge is made until renewal, when Medium is used. | 37 |
| AC-SUB-15 | Given a kindergarten adding 30 staff sign-ins, then its price doesn't change. | 36 |
| AC-SUB-16 | Given a monthly plan, when Marketing is added on 11 June, then it works at once and the next invoice charges 20/30 of the month's Marketing price for June, to the sen. | 53 |
| AC-SUB-17 | Given a monthly plan, when HR is removed on 11 June, then HR works until 30 June, locks on 1 July, and nothing is refunded. | 54 |
| AC-SUB-18 | Given a yearly plan, when the owner cancels in month 4, then the kindergarten stays Active until the end of month 12 and nothing is refunded. | 55 |
| AC-SUB-19 | Given an issued invoice with a mistake, when vendor staff correct it, then the invoice is unchanged and a credit note is issued, with the next number in order. | 47 |
| AC-SUB-20 | Given a payment received online or recorded by vendor staff, then a receipt is sent to the owner and billing contacts. | 49, 50 |
| AC-SUB-21 | Given an invoice due 1 March and unpaid, when it's 14 March (the last day of grace), then everything works and the owner and billing contacts see a banner naming 15 March. School admins and other staff see nothing. | 33, 62, 63 |
| AC-SUB-22 | Given the same invoice still unpaid at 00:00 on 15 March (Malaysia time), then every paid add-on is read-only: pages open, every save is refused with the read-only message, and the core and export work in full. | 61, 64, 69 |
| AC-SUB-23 | Given a kindergarten in Read-only, when the overdue invoice is paid, then its add-ons are full again at once with all data as before. | 70 |
| AC-SUB-24 | Given a kindergarten in Read-only, when a parent sends the public enquiry form, then the enquiry is saved, and the leads list shows it read-only. | 65 |
| AC-SUB-25 | Given a kindergarten in Read-only with a timetable scheduled for next Monday, when Monday comes, then it goes live. | 65 |
| AC-SUB-26 | Given vendor staff extend the read-only date to 22 March with a reason, then nothing becomes read-only before 22 March, and the change is recorded with who and why. | 67 |
| AC-SUB-27 | Given an invoice unpaid for 60 days, then the kindergarten is not cancelled by itself. Vendor staff may cancel only after recording a notice sent at least 14 days earlier. | 68 |
| AC-SUB-28 | Given a kindergarten in Overdue, Read-only or Cancelled, when its owner asks for an export, then it's prepared and downloadable. | 61, 71, 78 |
| AC-SUB-29 | Given a staff member who isn't a SUPERADMIN or the owner, when they try to export, then it's refused. | 79 |
| AC-SUB-30 | Given an export requested, then the person signs in again first, the link stops working after 7 days, and the export is logged. | 79 |
| AC-SUB-31 | Given an export, then it holds every area's data (children, attendance, incidents, staff, pay, appraisals, leads, costs…) and the uploaded files, including those of locked add-ons. | 66, 78 |
| AC-SUB-32 | Given a kindergarten whose last paid day is 30 June, then from 1 July (the cancellation date) staff can't sign in, and the owner and SUPERADMINs see everything read-only with "Deleted on 29 September", and reminders go 30, 7 and 1 days before. | 72, 74 |
| AC-SUB-33 | Given a Cancelled kindergarten, when its 90th day has passed, then its data and files are gone, a deletion record without personal data remains, and its invoices are still kept. | 58, 74 |
| AC-SUB-34 | Given a Cancelled kindergarten on day 40, when vendor staff reactivate it and the new invoice is paid, then it's Active with all data as on the cancellation date. | 73 |
| AC-SUB-35 | Given one of two kindergartens in an account cancelled, then the other is unaffected. | 77 |
| AC-SUB-36 | Given a kindergarten that has used 50 AI uses this month, when someone uses AI, then it's refused with the reset date, nothing is charged, and the non-AI way still works. | 40, 41 |
| AC-SUB-37 | Given a kindergarten without Finance & Analysis, when anyone tries the AI P&L reading, then it's refused. | 22 |
| AC-SUB-38 | Given a kindergarten admin, then Settings has no place to enter an AI provider key or raise the AI limit. | 44 |
| AC-SUB-39 | Given vendor staff with no permission from a kindergarten, when they try to open its children or staff, then it's refused. | 80, 82 |
| AC-SUB-40 | Given a SUPERADMIN gives vendor support 24 hours' permission, then vendor staff can read but not change, every screen they open is logged and readable by the kindergarten's admins, and access ends after 24 hours or when withdrawn. | 80, 81 |
| AC-SUB-41 | Given account 1 (the user's school), then it has a plan, invoices at RM0 and the same states as any customer, and its SUPERADMINs can't change its plan. | 85, 86 |
| AC-SUB-42 | Given any kindergarten, account 1 included, then Backend Architecture, Database Design, Test Catalog and the Settings test tools can't be opened. | 15, 87 |
| AC-SUB-43 | Given an Analysis report reading Marketing data, in a kindergarten without Marketing, then the report is shown locked, naming Marketing. | 23, 24 |
| AC-SUB-44 | Given a part payment on an invoice, then the invoice stays unpaid for the rest and the read-only date is unchanged. | 51 |
| AC-SUB-45 | Given a Small-band kindergarten with 60 active children, when a 61st child is enrolled or a new branch is added, then it's saved, and the next monthly invoice uses the Medium band. | 36, 88 |
| AC-SUB-46 | Given a kindergarten in Read-only, when a school admin who isn't the owner or a billing contact opens a read-only add-on, then they see that it's read-only and "Contact your account owner, ⟨name⟩", with no amount, invoice or payment link. | 33, 69 |
| AC-SUB-47 | Given HR is read-only, when a monthly appraisal date passes, then no appraisals are created. When the invoice is paid in a later month, then only that month's appraisals are created, and those due during Read-only aren't shown as late. | 89 |
| AC-SUB-48 | Given HR is read-only, when a new staff member sends the public join form, then it's saved and waits. Approving it is refused until HR is active, but an admin can add the person to the staff list. | 65, 90 |
| AC-SUB-49 | Given a kindergarten with nothing unpaid whose read-only date is 7 days away (its new licence not yet issued), then vendor staff are alerted. The kindergarten's state doesn't change because of a vendor-side outage. | 91 |

## 8. Data, privacy and audit (PDPA)
| Topic | Position |
|---|---|
| **Who controls the data** | Each customer (the business that runs the kindergarten) is the **data user** (the PDPA's word for controller) for its children's, parents', staff's and applicants' data ⚠. |
| **Who processes it** | The vendor is the **data processor**: it holds and processes the data only to run KinderCore for the customer, on the customer's instructions ⚠. Since the 2024 amendment, processors are directly bound by the Security Principle ⚠ (PDP (Amendment) Act 2024; JPDP guidelines). |
| **The vendor's duties** (to write into the customer terms) | Process only for the service. Keep the data secure and separate per kindergarten. Bind vendor staff to confidentiality. List the sub-processors (hosting, email, payment gateway, AI providers) and tell customers before adding one. Tell customers of a breach without delay (BR-SUB-84). Help the customer answer access, correction and portability requests (BR-SUB-78). Return the data (export) and delete it at the end (BR-SUB-74). Never use customers' data for anything else, including training AI or the vendor's marketing. |
| **The customer's duties** (for the terms) | Consent and notices to parents and staff. Children's photos and names only with parent consent ⚠. Who in their school sees what (access roles). Their own retention of records they must keep. Answering parents and staff. Appointing a data protection officer if the law requires it of them ⚠. |
| **The vendor's own data** | The account, its owner, billing contacts and billing company: the vendor is the data user for these. Invoices kept 7 years ⚠ (BR-SUB-58). |
| **Retention and deletion** | Customer data: kept while the kindergarten exists, deleted 90 days after cancellation (user), backups age out after (Q16). Export logs, vendor-access logs and the deletion record: kept with the vendor's records. None holds children's data. |
| **Children's data** | The most sensitive data in the app. Never in the vendor's reports, emails, error logs or AI calls (BR-SUB-82, 83). Vendor staff see it only with permission (BR-SUB-80). |
| **Audit** | §10. Logged: plan changes, state changes, grace changes, exports, vendor access, deletions. |

Sources to confirm, with the date checked: PDPA 2010 and the PDP (Amendment) Act 2024 (processor duties, breach notification,
DPO, portability, cross-border transfer): **JPDP**. SST on IT services and the registration threshold: **JKDM (Customs)**.
e-Invoicing phases and the small-business exemption: **LHDN MyInvois**. Record keeping: **LHDN**. Direct debit products:
**PayNet** and the chosen gateway.

## 9. Notifications and reports
**To the account owner and billing contacts (email; in-app for the owner):**
| When | Message |
|---|---|
| Invoice issued | The invoice, how to pay, the due date |
| Payment received or recorded | The receipt |
| Auto-charge failed | What failed, a link to pay another way |
| Overdue: the day after the due date, a week after it, and the last day of grace | What's unpaid, and the date add-ons become read-only |
| Read-only (the day after the grace ends) | Add-ons are read-only, core and export still work, how to pay |
| Active again | Thanks, everything is back |
| Price change | 30 days ahead |
| Yearly renewal | 30 days ahead |
| Upgrade request sent | Who asked, for what |
| Cancellation confirmed | Cancellation date, deletion date, how to export |
| Deletion coming | 30, 7 and 1 days before |
| Deleted | Confirmation |

**To the account owner and billing contacts (in-app):** the Overdue and Read-only banners, with amounts and how to pay.

**To school admins (in-app):** in Read-only only, which add-ons are read-only and the account owner to contact (no amounts); Ask my admin requests; AI allowance at 80% and used up.

**To vendor staff:** upgrade and top-up requests; auto-charge failures; kindergartens becoming read-only, and invoices 60 days unpaid;
cancellations with reasons; bank transfers waiting to be recorded; **any kindergarten with nothing unpaid that is 7 days from a read-only date** (BR-SUB-91).

**Vendor reports:** monthly recurring revenue (by add-on and band); accounts and kindergartens by state; overdue list by age;
cancellations by reason and month (churn); upgrade requests and how many became sales; AI uses against allowance by
kindergarten, and the vendor's AI cost; discounts in force and when they end.

## 10. Non-functional needs
- **Scale:** the number of customers is unknown, so nothing may depend on vendor staff doing routine work per customer.
  Invoices, receipts, reminders and state changes run on their own. Plan for hundreds of kindergartens. A large one has 500
  children and 80 staff.
- **Isolation:** one kindergarten's data can never be read from another, by any screen, report, export, AI call or search
  (architect).
- **The entitlement is checked on the server** for every request, and the change from Overdue to Read-only happens at 00:00
  Malaysia time on the day after the grace ends.
- **Audit:** every change to a plan, discount, state, grace date, cancellation, reactivation, deletion, export and vendor
  access is recorded (who, when, before and after) and can't be edited.
- **Availability:** billing problems must never stop the core. A vendor-side outage never changes a kindergarten's state:
  each kindergarten runs on the licence it holds. A payment recorded during an outage only reaches the licence once the
  vendor side is back, so the vendor side alerts 7 days before any read-only date of a kindergarten with nothing unpaid (BR-SUB-91).
- **Money** in RM to the sen. Dates in Malaysia time. Months named on invoices and screens.

## 11. Edge cases
| Case | Handling |
|---|---|
| January intake: the count jumps from 55 to 80 on 1 January | Monthly: the 1 January invoice counts children whose start date is 1 January, so it's Medium from January. Yearly: unchanged until renewal (BR-SUB-37). |
| Withdrawals in December before the year-end | Counted on the invoice date only. A band only goes down on the next monthly invoice. |
| A school that doesn't use the Students module yet (no children entered) | Smallest band. The vendor's sales chat sets the expectation. |
| Read-only during payroll week | Pay can still be read and printed. Changes wait for payment. Staff pay itself is never blocked by the app ⚠ (Employment Act wage timing is the employer's duty). |
| Paid by bank transfer, proof sent but not yet recorded | Vendor staff record it, or extend grace (BR-SUB-67). |
| Auto-charge card expires | Charge fails, the owner is told and Overdue starts as normal. |
| Chargeback months later | The invoice becomes unpaid from its due date (BR-SUB-56). If that's past 14 days, Read-only from the next day. |
| Owner unreachable (illness, death, falls out with partners) | Vendor staff act on the billing company's written instruction (e.g. a directors' letter with SSM details) to change the owner (BR-SUB-9). |
| A kindergarten is sold to a new owner | Later: moving a kindergarten to another account. Until then, the old owner exports, cancels, and the new owner starts a new account and imports. ⚠ PDPA: children's and staff data moves with the business only under the sale's terms. |
| Owner wants a branch split into its own kindergarten (or two merged) | Out of scope. A new kindergarten and an import from the export. |
| Staff member works at two kindergartens of one account | One sign-in, two staff records (BR-SUB-6). Pay and appraisals are separate. |
| A parent asks the vendor directly for their child's data | The vendor passes it to the kindergarten (the data user) and doesn't answer itself (§8). |
| Customer asks to delete a single child's or staff member's data | The kindergarten's own job in the app, as today. Not a vendor job. |
| A Cancelled kindergarten's records that the school must keep (fee records, payroll, incident logs ⚠) | The school keeps them from its export. The cancellation message says so. |
| Vendor support needs data to fix a bug while the admin is unreachable | Not allowed. Support works from the error logs, which hold no personal data, or waits for permission (BR-SUB-80). |
| The user's own school owes nothing (RM0) | Never Overdue. Same rules otherwise (BR-SUB-85). |

## 12. Open questions
**Parked 2026-12-14.** Every question below stays open until the work is picked up again. Five were put to the user on
2026-12-14 and are still unanswered — ask them first when this resumes:
1. **Packaging:** what's in the core and which add-ons (Q2, Q3).
2. **Price by children:** price grows with active-children bands; branches and staff unlimited (Q6).
3. **Read-only keeps running:** what was already set keeps running and public forms keep taking enquiries (Q14).
4. **Who sees payment messages:** only the owner and billing contacts (Q13).
5. **Own school as customer 1:** account 1 on the same rules, 100% house discount (Q17).

| # | Question | Options | Recommendation | Answer (date) |
|---|---|---|---|---|
| Q1 | An owner's several kindergartens: separate kindergartens, or one kindergarten with branches? | a) always separate; b) always branches; c) **branches when one business, separate kindergartens when separate businesses** | **c**, decided at set-up (§1.1). Keeps "account → kindergartens → branches". | |
| Q2 | What's in the core? | a) settings and users only; b) **plus children's records, enrolment, attendance, incident reporting, staff list, Help & feedback, export** | **b**: child safety first, and children set the price | |
| Q3 | The add-ons | a) one per module (6); b) **Marketing, HR, Operation, Finance & Analysis (4); Tools not sold, split up** | **b** | |
| Q4 | Sell anything smaller than a module (e.g. the Planner)? | a) **no, not at the start**; b) Planner on its own; c) several | **a**, but keep the option open (BR-SUB-21) | |
| Q5 | One sign-in across an account's kindergartens; the owner top admin of each? | a) **yes** (the architect plans it as a later step, ADR 0035 step 7; separate sign-ins until then); b) separate sign-ins per kindergarten for good | **a** | |
| Q6 | What the price grows with | per branch; **per active child, in bands**; per staff; fixed plans | **children bands, branches and staff unlimited** | |
| Q7 | The prices in §6.3, the yearly discount, the bundle discount and the set-up fee | as proposed, or other | Check competitors and costs (§6.3), then talk to 3 to 5 owners before quoting | |
| Q8 | AI: allowance and top-ups on the vendor's keys, or customers' own keys? | a) **allowance + top-ups, vendor keys only**; b) customers bring their own keys; c) charge per use | **a**: no surprise bills, simpler support | |
| Q9 | Billing timing and go-live | **calendar months in advance; first invoice paid before go-live (vendor may override)**; or by anniversary date; or pay after go-live | **as in bold** | |
| Q10 | Mid-period changes and cancellation | **add: now, charged by the day; remove / cancel: end of the paid period, no refund; no late fees** | **as in bold**. Industry norm. | |
| Q11 | Who may export | a) **owner and SUPERADMINs**; b) owner only; c) any admin | **a**: it holds every child's and staff member's data, pay included | |
| Q12 | A debt that's never paid | a) **vendor may cancel after 60 days, with 14 days' notice**; b) stay Read-only indefinitely; c) cancel by itself | **a**: never by itself | |
| Q13 | Who sees billing, overdue notices and how to pay | a) **only the owner and billing contacts; school admins see what's included, AI usage and, in Read-only, which add-ons are read-only and who to contact; staff nothing**; b) admins see the overdue banner and how to pay too | **a**: the price and a late payment are the owner's business, and some admins are employees. Put to the user by the main session (its decision 4); answer pending | |
| Q14 | In Read-only, should things already set keep running, and public forms keep taking enquiries? | a) **yes**; b) everything stops | **a**: losing a parent's enquiry hurts the school, and stopping a timetable disrupts children's day | |
| Q15 | Reactivation after cancellation | a) **within 90 days, data as it was, after a new first payment**; b) not allowed | **a** | |
| Q16 | Vendor support access and breach terms | **permission per kindergarten, 24 hours, read-only, logged; breach notice within 24 hours; backups age out within 30 days of deletion (ADR 0035)** | **as in bold**. Put these in the customer terms, drafted by a lawyer ⚠ | |
| Q17 | The user's own school as customer number 1 | a) **account 1 on the same rules, all add-ons at a 100% house discount, a separate vendor sign-in**; b) stays outside the subscription system | **a**: the vendor's own school tests every rule first | |
| Q18 | Help & feedback: do staff of other schools send bug reports and feature requests straight to the vendor? | a) **yes, and the school's admins see their own school's ones**; b) only admins can send | **a** for bugs; consider **b** for feature requests | |
| Q19 | A service promise (uptime, support hours, response time) | none at the start; a simple written promise | A simple promise (e.g. support on Malaysian working days, reply within 1 working day) before the first paying customer | |

**Risks to note (not questions):**
- **R1. Product fit:** most buyers look first for parent fee billing, a parent app and KSPK progress reports, which KinderCore
  doesn't have. Selling it as "run your staff and your school" avoids disappointment. Those products are backlog ideas, not part of this.
- **R2. Legal set-up before the first paying customer** ⚠: customer terms with a data processing part (PDPA), a privacy
  notice for the vendor (today's Privacy Policy page is written for one school), SST and e-invoicing (accountant), and where
  the data is hosted. If hosted outside Malaysia, PDPA cross-border transfer rules apply (s.129, amended 2024) ⚠.
- **R3. Thin child records:** the core promises children's records and safety, but a child's record today holds no allergies,
  medical notes or authorised pick-up persons (`DOMAIN.md` §3). A buyer may assume it does.

## 13. Implementation notes (for developers and the architect)
- **Modules today:** `src/constants/authModules.ts` (MARKETING, STUDENTS, HR, FINANCE, OPERATION, ANALYSIS, TOOLS). Functions:
  `src/constants/accessRoles.ts` `ACCESS_FUNCTIONS`, built-in roles `BUILT_IN_ROLES` (the Principal role holds every module, so
  BR-SUB-29 applies to it). Entitlements sit **above** access roles: the check is "the role allows it AND the kindergarten's
  entitlement allows it" (BR-SUB-19). Read-only needs a server-side refusal of writes per module (BR-SUB-18).
- **Core across modules:** incident reporting is already open to any signed-in user (`POST /incidents`, `GET /incidents/mine`,
  `incidents.routes.ts`). The managers' incident log (`OPERATION_INCIDENT_MANAGE`) stays with Operation. The attendance reader
  (`/attendance`, Settings → Attendance reader, an admin-issued key) must stay working in Read-only (AC-SUB-6).
- **Tools split (BR-SUB-14):** templates and forms (`/settings/whatsapp-templates`, enquiry and job forms, form links) and bug
  reports and feature requests (`BugReport`, `FeatureRequest` tables) move out of TOOLS. The Planner already left Tools (ADR 0034).
- **Vendor-only pages (BR-SUB-87):** `/admin/architecture`, `/admin/database-design`, `/admin/test-catalog`, `/settings/test/*`.
  `/admin/access-log` and `/admin/year-rollover` belong to the kindergarten.
- **System roles:** `User.role` is SUPERADMIN / ADMIN / USER. In a multi-customer setup these are per kindergarten, and the
  vendor role sits above them, outside any kindergarten (BR-SUB-27, 86).
- **AI (ADR 0008):** `services/ai/` already has a monthly limit (`config.ts` `monthlyLimit`) and logs every request
  (`AiRequest`). The allowance (BR-SUB-40) becomes a per-kindergarten, vendor-set limit. Settings → AI's provider keys become
  vendor-only (BR-SUB-44). AI features: `pnl-reading` (Finance), `message-rewrite` (Marketing), `guide-poster` (Operation, an
  image: 5 uses), `career-mission-reading` (HR), in `services/ai/registry.ts`.
- **Active child (BR-SUB-35):** `Student` with `withdrawnAt` empty and `startDate` on or before the count date.
- **No export exists today** (BR-SUB-78). Only imports (leads, candidates, students, missions, operating costs).
- **Privacy page:** `kindercore-frontend/src/pages/PrivacyPolicyPage.tsx` is written for one school. A vendor version is needed (R2).
- **ADR 0035 (Proposed, 2026-12-14), the architect's design, differed from these rules in six places when first checked.** The architect reports it has since been aligned (2026-12-14; not re-checked here). Kept for the record:
  1. **Limits:** the ADR's licence refuses a new branch or active child over a limit. BR-SUB-36 and 88 say branches are unlimited and a band is a price step, never a cap. A child must never go unrecorded because of a plan.
  2. **Jobs and notifications in Read-only:** the ADR skips a read-only feature's jobs (timetable publisher, event reminders) and notifications. BR-SUB-65 says what was already set keeps running (Q14), except the appraisal scheduler, which pauses (BR-SUB-89, agreed with the architect).
  3. **Public forms in Read-only:** the ADR refuses every non-GET for a read-only feature. BR-SUB-65 keeps the public enquiry, job and new-staff (`POST /api/staff-joins`) forms accepting (Q14, BR-SUB-90).
  4. **The read-only message:** the ADR's "Your subscription is overdue…" would reach every staff member. BR-SUB-33 and 69 say only the owner and billing contacts see payment messages; school admins see read-only and who to contact; others see "Read-only for now. Ask your admin".
  5. **Who exports, and what Cancelled allows:** the ADR says "an admin" exports and that, once ended, admins sign in to export only. BR-SUB-79 says the owner and SUPERADMINs (Q11), and BR-SUB-72 says they can also read.
  6. **No valid licence = "core only, read-only":** the core must stay **full** (BR-SUB-12, 13). A licence problem must never stop attendance or incident reporting.
  These match: the plan check comes before the admin bypass (BR-SUB-19, 27), grants already stored are kept (BR-SUB-29), locked not hidden (BR-SUB-30), separate vendor sign-ins (BR-SUB-86), developer pages vendor-only (BR-SUB-87), the school can only lower the AI limit (BR-SUB-44), and 30-day backups. Also for the architect: an AI image counts as 5 uses (BR-SUB-40); billing by calendar month in advance (BR-SUB-48) sets `paidUntil` to a month end; the invoice is per kindergarten (BR-SUB-46), addressed to its billing company.
- **Hosting, tenancy and the payment gateway** are the architect's (in progress). Moving today's data into account 1 /
  kindergarten 1 is part of that plan.

## Change log
| Date | Change |
|---|---|
| 2026-12-14 | **Parked** at the user's request (own use only for now; keep the architecture sellable). Status set to "Draft — parked". No rule changed. The five decisions put to the user (packaging Q2/Q3, price by children Q6, read-only keeps running Q14, who sees payment messages Q13, own school as customer 1 Q17) stay open, listed at the top of §12. |
| 2026-12-14 | Four points from the architect settled: the appraisal scheduler pauses in Read-only and restarts with the current period only (BR-SUB-89); overdue notices and how to pay for the owner and billing contacts only, school admins see read-only and who to contact (BR-SUB-33, 63, 69, Q13; user's answer pending); the new-staff join form keeps accepting in Read-only (BR-SUB-65, 90); a vendor-side outage never changes a state, with a 7-day alert (BR-SUB-91, §10). AC-SUB-21 changed; AC-SUB-46 to 49 added. |
| 2026-12-14 | Draft written from the user's answers (customers, several kindergartens per owner, no self sign-up, no trial, 14 days' grace then read-only, core and export never locked, deletion 90 days after leaving) and the BA's proposals for packaging, pricing, payment, lifecycle details and PDPA. BR-SUB-1 to 88, AC-SUB-1 to 45, UC-SUB-1 to 13, Q1 to Q19. Backlog FB-38. Checked against ADR 0035 (Proposed): grace counted from the due date to match it; BR-SUB-88 added (a band is never a cap); six differences listed in §13. |
