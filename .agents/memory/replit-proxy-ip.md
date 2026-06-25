---
name: Replit proxy & client IP
description: How to get a trustworthy client IP for rate limiting / logging behind Replit's shared proxy
---

# Client IP behind Replit's shared proxy

Express apps here run behind Replit's shared reverse proxy (one hop). To get a real client IP:

- Set `app.set("trust proxy", 1)` in the Express app setup.
- Then use `req.ip` only.

**Why:** Do NOT read `x-forwarded-for` manually in route code — a non-browser client can spoof the header and rotate fake IPs to bypass IP-based brute-force / rate limiting. With `trust proxy` set, Express parses the forwarded chain correctly and `req.ip` reflects the trusted client IP.

**How to apply:** Any time you key something on client IP (rate limiters, attempt counters, audit logs), rely on `req.ip` with `trust proxy` configured — never raw headers.
