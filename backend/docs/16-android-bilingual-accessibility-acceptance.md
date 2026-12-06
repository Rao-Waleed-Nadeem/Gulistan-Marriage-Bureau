# 16. Android, Bilingual & Accessibility Acceptance (`T-053`)

**Status:** HEADLESS CHROME MOBILE/RTL/A11Y VERIFIED — PHYSICAL ANDROID HARDWARE ACCEPTANCE PENDING OWNER  
**Date:** 2026-12-06  
**Task:** `T-053` (Complete real Android, bilingual and accessibility acceptance)  

---

## 1. Real Headless Chrome Mobile Viewport & Accessibility Verification (`npm --prefix frontend run verify:a11y`)

Executed `frontend/scripts/verify-android-a11y.mjs` against the production `vite preview` bundle (`frontend/dist`) using Google Chrome (`C:\Program Files\Google\Chrome\Application\chrome.exe`) over Chrome DevTools Protocol (CDP):

| Check / Viewport | Observed Result |
|---|---|
| **Android Budget (`360×640`, mobile)** | `dir="rtl"`, `lang="ur"`, `scrollWidth: 360` (`horizontalOverflow: false`), `hasNav: true`, `hasMain: true`, `hasH1: true`, `hasCanvas: true` (300-frame animation), `22` interactive targets, `0` undersized targets |
| **Android Standard (`390×844`, mobile)** | `dir="rtl"`, `lang="ur"`, `scrollWidth: 390` (`horizontalOverflow: false`), `0` undersized targets |
| **Android Flagship (`412×915`, mobile)** | `dir="rtl"`, `lang="ur"`, `scrollWidth: 412` (`horizontalOverflow: false`), `0` undersized targets |
| **Bilingual Switch (`UR <-> EN`)** | Clicked `"English"` toggle: `before: { dir: "rtl", lang: "ur" }` -> `after: { dir: "ltr", lang: "en" }` |
| **Keyboard Focus & Runtime Errors** | `Tab` moved focus to `BUTTON`; `runtimeExceptions: 0` |
| **Defect Fixed During Verification** | Mobile hamburger button in `frontend/src/components/layout/Navbar.tsx` measured `38×38 px`; updated to `min-w-[44px] min-h-[44px]` (`44×44 px` minimum touch target) and re-verified (`0` undersized targets) |

Automated contrast, Unicode bidi isolate (`LRI`/`PDI`), and bilingual formatting suites (`frontend/src/lib/accessibility.test.ts` and `frontend/src/lib/device_matrix.test.ts`) also pass within `npm --prefix frontend test` (`201/201 PASS`).

---

## 2. Physical Android Device Acceptance Script (Owner Action — `09-MANUAL-OWNER-ACTIONS.md` §3.1)

> [!IMPORTANT]
> Headless Chrome mobile emulation does **not** replace physical Android hardware testing. Perform the steps below on an actual Android handset (Chrome for Android / Samsung Internet) before final go-live:

- [ ] **1. Bilingual & 300-Frame Scroll Smoothness:** Open staging URL in Chrome on Android -> scroll hero 300-frame canvas in Urdu (`RTL`) and switch to English (`LTR`) -> confirm smooth playback and zero horizontal scroll.
- [ ] **2. Touch Targets & Keyboard/TalkBack:** Open mobile menu, persona switcher, intake form, and modals -> confirm all buttons tap cleanly without mis-taps and TalkBack reads headings/buttons accurately.
- [ ] **3. Auth Magic-Link Return:** Trigger customer magic-link email -> open link from Android mail app -> confirm it returns cleanly into Chrome on Android with active session.
- [ ] **4. Private Photo Upload & Slow Network:** Upload a synthetic photo from Android gallery on throttled/slow 3G -> confirm upload completes, retry/error states are clear, and session-expiry prompt recovers cleanly.

**Physical Device Sign-Off:** Device/OS: `____________` | Browser: `____________` | `[ ] Verified by Owner`
