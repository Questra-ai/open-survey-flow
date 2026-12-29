# Security policy

OSL Flow is a library that draws a survey in the page or process that uses it. It is not a service, stores nothing and makes no network requests. The playground is a static page that keeps your survey in your own browser.

## What counts as a security issue

- A crafted OSL survey or graph that runs code, or puts markup of its own in the page.
- Input that makes the package hang or use unbounded memory.
- A compromised or malicious dependency, or a tampered release.

A graph that is wrong is an ordinary bug: open a public issue.

## Reporting

Use GitHub's private vulnerability reporting on this repository: **Security → Report a vulnerability** at <https://github.com/Questra-ai/open-survey-flow/security/advisories/new>. Do not open a public issue for it. Include the version, a small input that shows the problem and the impact you expect.

This is a working draft maintained on a best-effort basis. There is no promised response time and no bug bounty.
