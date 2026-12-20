# Using Stockroom

## Team accounts

On the first visit, create a Manager account with a password of at least 10 characters. Other users can choose **Sign up** and request a role. A Manager can approve requests or create accounts under **Settings → Team accounts**. Select the matching role when signing in.

Users in the same store share inventory. To try multiple roles at once, use separate browser profiles. The app has no password reset, account disabling or role editing controls.

## From request to delivery

1. Find a part by SKU or scan it with a supported camera. Choose **Request restock** and enter the quantity and reason.
2. A Manager reviews the request in **Restocking** and records the supplier, order reference and expected delivery date. Stockroom records the order locally. The team sends it to the supplier separately.
3. Staff or a Manager records accepted and rejected units. Only accepted units increase the balance.

Each SKU can have one open request or order at a time. To remove a part, a Manager must resolve any open request or order, open the part in **Inventory** and confirm **Delete part**. This removes the remaining units from inventory. **Activity** keeps the old transactions and records who deleted the part.

## Alerts and analytics

Parts at or below their minimum appear in **Notifications**. Each person can mark alerts as read. A stock change can trigger a new alert. Replenishing above the minimum clears the shortage. Alerts appear only in the app, which refreshes every 20 seconds while visible.

**Analytics** shows the share of SKUs with at least one unit on hand. Low stock counts as available. The chart separates healthy, low and out-of-stock parts.

Select 7, 30 or 90 days to compare issues, accepted deliveries and count adjustments. The reporting window uses UTC calendar days. Opening balances are excluded from movement totals.

## Local data

Stockroom runs on the local computer. Keep the server bound to the loopback address. Public access would require a separate deployment with HTTPS, persistent storage and protected account setup.

Stop the server before backing up `stockroom.sqlite`. Keep the database and its companion files private.

### Import an older catalog

Stop the server and use a backup copy of the old database.

```powershell
node import-catalog.mjs "C:\path\to\supply_chain.db"
```

The import adds names, codes, quantities and minimums to **My store**. It skips existing codes and leaves out logins, purchases and prices. Check storage bins and critical flags before using the imported parts.
