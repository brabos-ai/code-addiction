# Preset: `vsl`

**Use when:** selling or booking via a Video Sales Letter (VSL) — demos, high-ticket services, workshops, coaching, or complex offers that convert better after a 3–15 minute spoken pitch.

**Copy spine:** Hook → Story / Mechanism → Proof → Offer → CTA (both in video script structure and page layout).

## Section Sequence

1. **Minimal Top Strip:** brand identifier only (no outbound nav links that leak viewers before the pitch).
2. **Pre-Headline + Headline + Video Player (Above the Fold):**
   - Eyebrow/Pre-headline: specific call-out ("For [audience] struggling with [specific problem]").
   - `<h1>`: curiosity + concrete promise ("How [audience] achieve [outcome] without [main objection]").
   - **VSL Player:** 16:9 `aspect-video` container with explicit poster image, visible play affordance, captions/transcript toggle, and no CLS jump. **Never rely on unmuted autoplay**; provide clean click-to-play or muted preview with obvious unmute button.
3. **Primary CTA Block (Immediate or Timed Reveal):**
   - Support an optional **pitch-time reveal** (or always-visible CTA for high-intent/returning visitors — persist reveal state in `sessionStorage` so reload never re-hides the button).
   - High-contrast button + brief sub-CTA note (what happens on click).
4. **Video Takeaways / Mechanism Summary:** 3–5 bullet takeaways for skimmers who scan before watching or after pausing.
5. **Proof & Case Results:** verifiable testimonials or case outcomes matching the video claims (`[PROOF_SLOT]` if pending).
6. **Offer Recap & Guarantee:** what is included, honest schedule/capacity constraints (only if real), and plain-language risk reversal.
7. **Objection FAQ (4–6 items) + Repeat CTA + Compliance Footer:** privacy, terms, disclaimers where applicable.

## VSL Script Outline (when authoring video copy in `design.md`)

Structure the video narrative in 5 timed beats:
1. **0:00–0:30 Pattern Interrupt & Hook:** name the target audience and exact pain/desired result.
2. **0:30–2:00 Problem & False Solutions:** why common approaches fail.
3. **2:00–5:00 Discovery & Unique Mechanism:** introduce the core insight and 3-step method.
4. **5:00–8:00 Proof & Case Walkthrough:** concrete numbers, demos, or real examples.
5. **8:00+ Offer, Guarantee & Clear CTA:** state deliverables, honest deadline/capacity if real, and tell the viewer to click the button below.

## Technical & Tracking Rules

- **Player performance:** lazy-load third-party iframe/SDK on interaction or use a lightweight poster facade so LCP stays fast.
- **Accessibility:** captions track/transcript available; keyboard-operable play/pause/mute controls.
- **Events:** `lp_view`, `video_play`, `video_progress_25`, `video_progress_50`, `video_progress_75`, `cta_revealed`, `cta_click`.

## Preset Checklist

- [ ] No distracting top navigation links competing with the video
- [ ] Video container locks `16:9` aspect ratio (`CLS <= 0.1`) with lightweight poster
- [ ] Skimmers get core takeaways and CTA access even without finishing the whole video
- [ ] Any timed CTA unlock persists across reloads and honors `reduced-motion`
- [ ] Scarcity/capacity claims are backed by real rules, never fake timers
