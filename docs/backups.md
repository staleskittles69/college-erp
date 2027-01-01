# Backups

Nothing here is switched on by default. Turn backups on **before** a real school's data goes in.

## What needs backing up

| What | Where it lives | Covered by a database backup? |
|---|---|---|
| Students, staff, marks, attendance, fees, logins | MongoDB Atlas | Yes |
| Uploaded files (resources, assignment attachments) | Vercel Blob | **No**. Keep separate copies of any that matter |
| Settings such as `JWT_SECRET` | Vercel project settings | **No**. Keep them in a password manager |

## Turning on Atlas backups

Atlas's free clusters have no backups, so a paid cluster is needed. What each paid tier includes
changes, so check Atlas's current backup page first.

1. In Atlas, open the cluster and its **Backup** tab.
2. Turn backups on. Take a snapshot at least daily. Use point-in-time restore if the tier has it:
   with daily snapshots alone, up to a day of payments can be lost.
3. Agree with the school how long to keep backups, as they hold children's records.
4. Practise the restore below once before going live, then every few months.

## Restoring

Never restore over the live database. Restore into a **new** one, check it, then switch.

1. **Stop new changes.** Payments taken after the switch starts would be lost. Pause the site from the
   control panel if this copy has one; otherwise tell the office to stop using it.
2. **Restore** the chosen snapshot into a new, empty cluster from Atlas's Backup tab.
3. **Check it.** This only reads both databases and changes nothing. In PowerShell:

   ```powershell
   $env:ORIGINAL_MONGODB_URI = "the live database's address"
   $env:RESTORED_MONGODB_URI = "the new database's address"
   npm run scripts:check-restore
   ```

   - **Problems** must be fixed before switching: missing collections, missing index rules, or a
     receipt, invoice or refund counter that is too low.
   - **Differences** are for you to judge. An older backup naturally has fewer records.
4. **Fix low counters.** Otherwise the ERP hands out receipt numbers that are already on paper. The
   check prints the value each counter needs. In `mongosh`, connected to the **new** database:

   ```js
   db.financecounters.updateOne({ _id: "receipt" }, { $max: { value: 1234 } }, { upsert: true })
   ```

   Use `invoice` or `refund` for the others, then run the check again.
5. **Switch.** Change `MONGODB_URI` in the Vercel project to the new database and redeploy.
6. **Change `JWT_SECRET`** in the same redeploy. A backup brings back old login sessions; a new
   secret signs everyone out.
7. **Re-enter what's missing.** Anything after the snapshot is gone, including payments and password
   changes. Use paper receipts and the collections export to re-enter payments.
8. Keep the old database until the school confirms everything is right.

### If the live database is completely lost

The check needs both databases, so it can't run. Find the highest invoice, receipt and refund numbers
from printed copies, exports or emails, and set each counter to at least that number before anyone
takes a payment. If unsure, go well above: a gap in the numbers is safer than a repeat.
