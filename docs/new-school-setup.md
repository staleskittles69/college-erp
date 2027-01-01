# Setting up a new school or college

Each customer gets their own site and their own database. Never share either between customers.

## Before any real children's data goes in

These are not solved by the software. Get legal advice and settle them first:

- [ ] A privacy policy, and a written agreement with the school about who is responsible for the data.
- [ ] Parents' consent for storing children's data, and how it is recorded.
- [ ] **Uploaded files are public links.** Anyone who has a file's link can open it without logging in.
      Until that changes, don't upload anything private.
- [ ] How long records and backups are kept, and how they are deleted when a school leaves.
- [ ] The fee questions listed in [student-fees.md](student-fees.md#decisions-for-the-client-or-their-accountant).

Until then, try everything below with made-up names.

## 1. Database

- [ ] Create a new MongoDB Atlas project and cluster, with its own database user and a long password.
- [ ] Let the site reach it (Network Access).
- [ ] Turn on backups and practise one restore: [backups.md](backups.md).

## 2. Site

- [ ] Import the repository into a new Vercel project.
- [ ] Connect a Vercel Blob store if teachers will upload files.
- [ ] Add these settings for Production:

| Setting | Value |
|---|---|
| `MONGODB_URI` | The new database's address |
| `JWT_SECRET` | A **new** random secret (command in `.env.example`); never reuse another site's |
| `NEXT_PUBLIC_INSTITUTION_TYPE` | `school` or `college` |
| `NEXT_PUBLIC_INSTITUTION_NAME`, `_SHORT_NAME`, `_ADDRESS`, `_LOGO_URL` | The school's own details |
| `NEXT_PUBLIC_PLAN` | `basic`, `standard` or `premium` |
| `APP_URL`, `RESEND_API_KEY`, `EMAIL_FROM` | For password emails. Optional: without them, requests go to the admin's Settings page |
| `NEXT_PUBLIC_DEMO` | **Leave it out.** It shows public demo logins |

- [ ] Deploy, and check the login page shows the school's name and **no** demo buttons.

Changes to these settings need a redeploy.

## 3. First admin

Never run the `seed` scripts on a real site: their passwords are public. On your own computer, in PowerShell:

```powershell
$env:MONGODB_URI = "the new database's address"
npm run create-admin -- office@school.in "Full Name"
Remove-Item Env:MONGODB_URI
```

- [ ] Give the admin the password privately. It is shown once and must be changed at first login.
- [ ] Add a second admin in **Settings → Office logins**, so one lost password can't lock the office out.

## 4. Classes and people

- [ ] Classes (Branches in a college): add the defaults, then adjust them.
- [ ] Teachers: add each department's subjects.
- [ ] **Import**: download the templates, fill them in, and fix anything the check reports. Import
      teachers first, then students.
- [ ] Start with one class. Check a few records before importing the rest.
- [ ] Save the password list when it appears. It is shown once. Share it privately, then delete it.
- [ ] The ERP makes its own roll numbers. Tell the school its old ones are not carried over.
- [ ] Set up the timetable.

## 5. Fees

- [ ] Add the accountant in **Settings → Office logins**. They only see the fees pages.
- [ ] Create one fee schedule, issue it to a test student, and record a payment.
- [ ] Print the receipt and have the school's accountant approve its wording.
- [ ] Payments are recorded by hand; the ERP does not collect money online.

Receipt numbers are never reused, so a test uses up a number. To start real receipts at 1, do the
tests on a separate practice site.

## 6. Before opening it to everyone

- [ ] Log in once as an admin, accountant, teacher, student and parent.
- [ ] Use "Forgot password?" for a teacher, and check the email or the request in Settings arrives.
- [ ] Check it on a phone.
- [ ] Agree who the school contacts when something breaks.
- [ ] Pilot with one or two classes for a few weeks, alongside the school's current records.
