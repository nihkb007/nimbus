# Security

Please report vulnerabilities privately through GitHub's "Report a vulnerability" (Security tab), not in a public issue.

Nimbus handles device secrets (BIOS passwords, local admin defaults, domain-join blobs) and signed boot media, so these areas matter most:

- release signing and update verification (`server/`)
- request signing between ServiceNow and Nimbus Server (`servicenow/script_includes/IntuneImagingCrypto.js`)
- secret release to jobs and log scrubbing (`engine/`, `servicenow/`)

Never commit certificates, `.pfx` files, `.env` files or real instance names. `.gitignore` blocks the common ones.
