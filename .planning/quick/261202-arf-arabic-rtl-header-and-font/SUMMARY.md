---
status: complete
---

# Arabic RTL header alignment and Cairo font

- Replaced remaining physical ml/mr-auto with logical ms/me-auto (header itself fixed in 454a06d, untagged until now).
- Self-hosted Cairo (Arabic subset) in both font stacks; no letter-spacing under :lang(ar).
- Verified: web typecheck, 408 tests, build. Not checked visually in a running app.
