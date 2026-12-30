# Later

Ideas for after v1. Nothing here is started.

## Singing into the mic

Answer by singing the note. Pitch detection in an `AudioWorklet` (autocorrelation
or YIN is enough for one voice), with a tolerance in cents and an octave-free match.
It would report a note through the same path as the piano and MIDI
(`onInstrumentNote` in `Drill.tsx`), so grading doesn't change.

- The `Permissions-Policy` header in `next.config.ts` blocks the microphone today.
- The question has to finish before listening starts, or the mic hears the app.
- Audio should stay on the device, and the privacy policy should say so.

## More instruments

Violin, clarinet, trumpet, voice, a better piano. Add samples and a range to
`src/lib/audio/instruments.ts`, credit them in `docs/CREDITS.md` and
`src/lib/legal/credits.ts`, and re-match the loudness.

Leave `FIXED_SET_INSTRUMENTS` alone unless you mean to change the daily and open
friend challenges with it.

## App Store and Google Play

Wrap the same build with Capacitor. What changes:

- Sign in with Apple is required next to Google.
- Reminders use native push instead of web push.
- The API routes need a full address, since the app isn't served from the site.
- Real vibration on iPhone, which websites can't do.

## A paid tier

`can(user, feature)` already guards every entry point, and `FEATURE_PLAN` in
`src/lib/entitlements.ts` maps every feature to `free`. Still to decide and build:
what's paid, checkout (Stripe on the web, store purchases in the apps), and a server
route that sets `profiles.plan`. Users can't change that column themselves.

## Smaller things

- Listen mode for intervals and chords. Only scale degrees have it.
- Rhythm in dictation is heard but not graded. Tapping it would need its own input.
- Sound levels, tempo and timings were set by reasoning, not by ear.
- The daily's speed bonus and the placement test aren't tuned on real players.
- Changing a username. It's permanent today.
- A screen for reading reports. Today it's the Supabase table editor.
- The `streaks` table is unused and could go.
