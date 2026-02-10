# Security Policy

## Supported Versions

Security fixes are released on the latest `v0.1.x` minor/patch version on the `main` branch.

| Version | Supported |
| :--- | :---: |
| Latest `v0.1.x` | Yes |
| Older releases | No |

## Reporting a Vulnerability

Because PaneRust runs as a server control panel with Docker and scoped `sudo` integrations, please **do not** report security vulnerabilities through public GitHub Issues.

Instead, report vulnerabilities privately using **GitHub Security Advisories**:

1. Open the repository's **Security** tab on GitHub.
2. Click **Advisories** -> **Report a vulnerability**.
3. Include:
   - Affected component (`backend`, `frontend`, `deploy/*.sh`, or plugin ID).
   - Steps to reproduce or a minimal proof of concept.
   - Potential impact (e.g., auth bypass, path traversal, privilege escalation).

You will receive an acknowledgement as soon as possible, and we will coordinate a fix and advisory disclosure before publishing details.
