# Changelog

## 1.1.0 (2026-12-11)

- **Auto-split when money arrives.** Pockets notices when your NIM or USDT balance goes up and shows "+X arrived" with a one-tap split by your saved rule, or One pocket, Custom, Later. Balances are re-read on open, on refresh and when you come back to the app. Can be switched off; the split rule is editable in Wallet → Auto-split. Never moves funds.
- **Backup and restore, no backend.** Export a versioned JSON file, a QR code or a compact `PKT1` code; restore from a file or pasted code with schema/version checks, a preview and a confirmation. Backups contain only Pockets data, never keys, secrets or wallet addresses. Restore is also available on the welcome screen.
- Unit tests (`npm test`) and a feature test for both viewports (`npm run test:features`).

## 1.0.0 (2026-11-17)

- First release for the Nimiq Mini Apps Competition, Cycle III.
