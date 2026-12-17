# Evaluation

Measured on 17 December 2026 on one laptop. Raw results: [test/results.json](test/results.json). Repeat with `npm run measure`.

## Question

When the network cuts an instruction, how much of it does the listener actually hear, with and without Oriel?

## Method

- Two Chrome browsers in a real WebRTC call on one computer. A computer voice spoke five instructions.
- During each one, the speaker's audio packets were discarded for 0.6, 1, 2 or 3 seconds at a random moment: 20 cuts, plus 5 runs with no cut.
- Everything was recorded on the listener's side. "Normal call" is the live sound that arrived. "Oriel" is that plus what was played back, from the same call and the same cut.
- A separate, larger speech model that the app does not use wrote down what could be heard. Facts (medicine, amount, how often, food, days, warning sign, action) were then counted automatically.

## Results

| | Normal call | Oriel |
|---|---|---|
| Facts heard correctly | 41 of 64 (64%) | 64 of 64 (100%) |
| Whole instruction heard | 5 of 20 | 20 of 20 |
| Facts heard, 0.6 s cuts | 14 of 16 | 16 of 16 |
| Facts heard, 1 s cuts | 12 of 16 | 16 of 16 |
| Facts heard, 2 s cuts | 9 of 16 | 16 of 16 |
| Facts heard, 3 s cuts | 6 of 16 | 16 of 16 |

All 20 cuts were noticed. There were no false alarms in the 5 clean runs.

## What this does not show

- **It is a small test.** 20 of 20 does not mean it never fails. With this many trials, the true failure rate could still be as high as about 14%.
- **The voice was clear and synthetic.** Real accents, noise and emotion will be harder.
- **The network was one computer.** Mobile data, relays and two separate devices have not been tested.
- **"Normal call" means the same WebRTC call without playback.** Zoom, Meet and WhatsApp were not measured.
- **Hearing is not understanding.** No people took part, so this does not show that patients make fewer mistakes.
- **The method was improved along the way.** Earlier runs exposed playback that began in the middle of a phrase, and a cut that was not realistic. Both were fixed, and those runs are not reported as results.

## Real-call tests

Eight scenarios run between two real browsers: the full instruction journey, a dropout, repeated dropouts, a full disconnect, reloading, a slow camera permission, a third person, and mute. On the final design all eight pass. The full instruction journey was repeated most: it passed 9 of 10 runs. Once, the medicine's name was not recognised, although the dose was. This is why a person approves every instruction.

## Why English only

Tested on real recordings from Google's FLEURS dataset, about eight clips for each language:

| Language | Speech model | Word errors |
|---|---|---|
| Hindi | Whisper base | 131% |
| Hindi | Whisper small | 59% |
| Telugu | Whisper small | 100% |
| Telugu | Whisper small, trained on Telugu by IIT Madras | 14% |

The general models are not safe for instructions in either language. The Telugu-trained model is promising and is the natural next step, but it would need word timings, its own measurement and a native speaker's review.
