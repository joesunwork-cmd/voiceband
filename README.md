# VOICEBAND

VOICEBAND is a local Chrome prototype that records one voice take, generates a backing track, and maps the voice into an AutoTune-style melody.

## Run locally

Use a local server so Chrome allows microphone access:

```bash
cd outputs/voiceband
node server.mjs
```

Then open:

```text
http://localhost:4173
```

If port 4173 is busy:

```bash
PORT=4280 node server.mjs
```

PowerShell version:

```powershell
$env:PORT=4280
node server.mjs
```

The app has no backend, no external API, and no package install step. If microphone permission is unavailable, press `Demo voice` to test the full POP / ROCK / LOFI / 8-BIT song flow.

## Flow

1. Record one voice take.
2. Use `Re-record` if needed.
3. Pick `POP`, `ROCK`, `LOFI`, or `8-BIT`.
4. Press `Make autotune song`.
5. Use `Play`, `Stop`, `Remix`, or `Reset`.

## Audio engine

All sound is created with Web Audio API in the browser:

- AutoTune vocal: one recorded voice take is sliced and replayed at quantized note rates.
- Background drums: synthesized kick, snare, and hats.
- Bass: synthesized low notes following the backing progression.
- Chords / pad: generated backing harmony.
- Remix: keeps the same voice recording but creates a new melodic placement.
