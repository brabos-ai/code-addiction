# Preset: `saas-modern`

**Use when:** launching or converting traffic for a B2B/B2C SaaS app, developer tool, or AI workflow product where visitors evaluate capabilities, integrations, and pricing before starting a trial or booking a demo.

**Copy spine:** StoryBrand (SB7) or Problem → Mechanism → Proof.

## Section Sequence

1. **Navigation Bar (minimal):** logo, 3–4 anchor links (Features, Integrations, Pricing, FAQ), single high-contrast CTA (`Start free` / `Book demo`). No outbound header clutter.
2. **Hero (Above the Fold):**
   - Eyebrow: specific audience or category qualifier (optional).
   - `<h1>`: concrete outcome + who it is for (<= 10 words).
   - Subheadline: mechanism + time-to-value or friction removed (1–2 sentences).
   - Primary CTA + low-friction micro-copy (e.g., "No card required · 2-min setup" — only if true) + optional secondary anchor (`See how it works`).
   - Product visual: crisp UI screenshot, interactive preview, or annotated state diagram showing real product UI (reserve explicit aspect ratio).
3. **Trust Strip:** real customer logos, integration badges, or verifiable usage metric (never fake logos; use `[PROOF_SLOT: customer logos]` if unpopulated).
4. **Problem → Mechanism Contrast:** 3–4 concrete workflow failures replaced by the product's mechanism (Before vs After or 3-column pain/solution).
5. **Core Capabilities (3–4 Feature Blocks):** alternating or bento layout. Every block leads with user outcome, explains the mechanism in 2 sentences, and pairs a real UI capture/snippet.
6. **How It Works (3 Steps):** `1. Connect → 2. Configure → 3. Outcome`. Removes setup fear.
7. **Social Proof / Case Metrics:** 2–3 specific testimonials or metric cards naming role, company, and measurable delta.
8. **Pricing & Tier Anchoring:** 2–3 visible plans (e.g., Starter, Pro highlighted as recommended, Team/Enterprise), billing toggle if applicable, clear feature delta, guarantee or free-tier reassurance directly below.
9. **Objection FAQ (4–6 items):** security/privacy, migration/onboarding time, billing/cancellation, team limits. Accordion with `FAQPage` JSON-LD when appropriate.
10. **Final CTA + Lean Footer:** restate core outcome + primary CTA + legal/privacy links.

## Visual & Conversion Rules

- **Respect project tokens:** render bento cards, pricing borders, and CTA buttons using existing surface, border, and accent tokens.
- **Interactive restraint:** interactive tabs or billing toggles must stay keyboard-accessible (`aria-selected`, `button` elements) and avoid heavy client JS bundles on static sections.
- **Pricing clarity:** highlight one recommended tier via border/badge contrast; never hide mandatory usage limits in tiny footnotes.

## Tracking & Preset Checklist

- **Events:** `lp_view`, `hero_cta_click`, `pricing_tier_select`, `faq_toggle`, `signup_start` / `demo_click`.
- [ ] Hero explains product + audience + action in <5s without scrolling
- [ ] Product visual shows real workflow rather than generic abstract blobs
- [ ] Pricing tiers differ clearly on concrete limits/capabilities
- [ ] Every logo, metric, and quote is real or marked `[PROOF_SLOT]`
- [ ] Navigation links do not leak focus away from primary CTA
