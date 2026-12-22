# Proposed wording for temporary transfers

**Draft for review only.** Do not publish until the hosted workflow, target browsers, retention and security review are complete. Replace conflicting statements together in the Privacy Policy, Security Policy, Data Deletion page, terms, help pages, guides and FAQs. Check the current transfer text in `templates/components/policy_content.html` and `config/seo_config.py`. Do not change unrelated policies or search metadata.

## Privacy Policy

For temporary file transfers, your sending browser encrypts the file, its original name and its file type before upload. The receiving browser uses the secret key to verify and decrypt it. The normal encrypted workflow sends the server an encrypted copy and transfer information. The secret key stays on the devices and in the private QR, link or key you choose to share. Administrators cannot recover a lost key.

We can still see transfer identifiers, device pairing information, file counts, encrypted sizes, network addresses, request times and download confirmations. File sizes reveal the original byte length because the encryption overhead is fixed. Hosting providers may also keep operational logs. The session cookie contains access credentials. This protection applies to the temporary transfer step, including files a tool passes to Send files. It does not extend to creating an output in a tool, QuickEvent, Google Drive galleries or other services.

## Security Policy

Use HTTPS and check the site address. Share the private QR or secure link only with the intended receiver. It gives anyone who has it both a temporary invitation and the key for that connection. Anyone with a valid connection and the matching key can read those files. A connected device is not proof of identity. Confirm the receiver separately. If you use a six-digit code, send the separate secret key privately over another trusted channel.

The protection depends on the JavaScript delivered by the site and the security of both devices. Browser extensions, compromised software, QR scanners, screenshots, clipboard history and forwarding a link may expose a key. Only open downloads from people you trust.

## Data Deletion and terms

The server removes each encrypted copy after the browser confirms a download. New transfers expire after 30 minutes of inactivity. A confirmation cannot prove the browser wrote a file to disk. Keep your original until you check the downloaded copy.

Disconnect removes that receiver's access. Closing a tab can leave the server session active until expiry. Storage failures or service downtime can delay physical removal. Deleting a server copy cannot erase a file, message, clipboard entry, backup, log or key another person already has.

## Guides and FAQ

**How do I send a file?** Open Send files over HTTPS. Choose your files. Show the receiving device the private QR or share the secure link privately. Check that the intended receiver is ready, then choose Upload Files. Keep both tabs open to send more files with the same key. Reload Send files for a fresh key before changing recipients.

**How do I connect manually?** On Receive files, type the sender's six digits and select Connect Device. Paste the separate secret key into Unlock files. Select Use key, then Download or Download All. A code only connects the device. QuickQR's standalone pairing invitation also needs a separate key.

**Why did the link expire?** Pairing credentials last up to five minutes. The sender can renew pairing while a transfer is active. Transfers expire after 30 minutes of inactivity.

**Why am I being asked for a key again?** Refreshing the page clears the key. Reopen the private link while it is valid or ask the sender for the matching key. If that key has been lost or the file has expired, the sender must upload the file again.

**What if the wrong person saw my code or link?** Keep the key private. If someone saw your private link or key, reload Send files for a fresh key before uploading. A new key only protects future uploads.
