# GroupSave – Offline Savings Tracker

A lightweight installable Progressive Web App (PWA) for a group treasurer.

## Features
- Create multiple groups with daily, weekly, monthly, or custom-date contribution periods.
- Add members and record full or partial payments.
- Review each period, member totals, and payment history.
- Export all records or a single group as JSON and restore a backup.
- Stores data locally in IndexedDB; no account, server database, or internet is needed after the app has been loaded and cached.

## Important data note
Records are stored in the browser on the device where they are entered. They do not automatically sync to another phone. Use Export backup regularly and keep the backup somewhere safe.

## Deploy as a static site
Publish the contents of this folder as a static website. The publish directory is the folder containing `index.html`. HTTPS hosting is required for service-worker installation. After the first online visit, open the site in Safari and use Share → Add to Home Screen.

## Local testing
Serve this folder from a local HTTP server. Opening `index.html` directly as a file may prevent service-worker installation.
