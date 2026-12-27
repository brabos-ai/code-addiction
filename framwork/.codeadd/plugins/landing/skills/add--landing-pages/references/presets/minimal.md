# Preset: `minimal`

**Use when:** targeting high-intent visitors (branded search, waitlist, focused single-offer product, micro-SaaS, or consultation booking) where extra sections dilute momentum and speed matters most.

**Copy spine:** Crisp PAS (Problem → Agitate → Solution) or 1-sentence Value Prop + 3 Proof Bullets.

## Section Sequence

1. **Lean Header:** brand mark + at most one quiet secondary link (e.g., `Sign in` or `FAQ`). No multi-menu header.
2. **Hero & Immediate Action:**
   - `<h1>`: plain-language promise stating what happens when the user says yes.
   - Subheadline: who it is for + key differentiator in one sentence.
   - Primary CTA (or 1–2 field inline action if directly tied to the offer, e.g., domain/URL input or direct checkout/start button) + honest reassurance line.
   - Single focused visual or concise product snapshot (optional if typography carries the fold).
3. **Three Concrete Outcomes (or How It Works):** 3 short blocks (`Title` + 1–2 lines) explaining why the offer works and how fast the visitor sees results.
4. **Compact Proof Block:** 1–3 verifiable quotes, benchmark numbers, or credential bullets (`[PROOF_SLOT]` if pending).
5. **Offer / Guarantee & Final CTA:** exact scope of what the visitor gets, transparent price or next step, risk reversal, and single closing CTA.
6. **Micro-FAQ (3–4 questions, optional) + Minimal Footer:** legal links only.

## Visual & Conversion Rules

- **Whitespace as hierarchy:** generous vertical rhythm and tight reading measure (`max-w-prose` / `60–70ch`) so the eye moves straight from headline to CTA.
- **Zero-bloat payload:** target minimal client JS, zero heavy carousels, zero decorative animations that shift layout.
- **Typography-led contrast:** use existing display/body font scale cleanly; one accent color reserved exclusively for the primary CTA and active focus ring.

## Tracking & Preset Checklist

- **Events:** `lp_view`, `primary_cta_click`, `action_submit`, `faq_toggle` (if FAQ present).
- [ ] Total section count stays <= 5 content blocks (excluding footer)
- [ ] Copy passes in one pass with zero buzzwords or filler paragraphs
- [ ] LCP target easily met (no unoptimized hero video or oversized scripts)
- [ ] Single conversion goal repeated cleanly at top and bottom
- [ ] Mobile viewport shows headline, value prop, and CTA without scrolling
