# Oriel

**Be heard. Every word of it.**

On a weak network a video call can look fine and still swallow the one word that mattered: take *half* a tablet. Neither person knows it was lost. Oriel is a two-person video call that

1. **notices** when speech did not reach the listener,
2. **plays it back** in the speaker's own voice, then returns to live,
3. **shows the speaker** which important words were missed,
4. **checks understanding**: the listener says the instruction back and the app compares it,
5. **saves a card** on the listener's device that opens without internet.

The first use is remote medical consultation. Oriel never gives medical advice: a person approves every instruction and makes every final decision.

![The speaker sees exactly which words were missed](docs/missed-words.png)

## Start and stop

On Windows, double-click **Start Oriel** to start the app and open it, and **Stop Oriel** to stop it. You need [Node.js](https://nodejs.org) 20.19 or newer, and Chrome or Edge. The first start installs what it needs.

On any system: `npm install`, `npm run build`, `npm start`, then open http://localhost:5000.

The person who starts the call downloads the speech model once (about 80 MB). The other person downloads no model.

**On two devices.** Browsers allow the camera only on `https` or `localhost`, so a phone needs a secure address. The quickest way is a tunnel: `cloudflared tunnel --url http://localhost:5000`. Open the address it prints on both devices. Calls over mobile data will often also need a TURN relay; see `.env.example`.

## Five-minute demo

1. Start a call and open the link on a second device.
2. Choose **Test line**, then **Lose my voice for 3 seconds**, and straight away say: "Take half a tablet of paracetamol twice a day, after food, for five days."
3. The listener hears the missing words played back. The speaker sees which words were missed.
4. Press **Correct, share it**, then **Check they understood**.
5. Answer wrongly on purpose: "One tablet, twice a day." The speaker sees the mismatch. Explain again and answer correctly.
6. End the call, turn the internet off, and open the saved card.

The cut is real: audio packets are thrown away before they leave the device.

## What is where

```
client/src/ui       screens
client/src/call     the call, reconnection and playback
client/src/lib      finding gaps, reading instructions, comparing answers
client/src/speech   speech to text, on the speaker's device
server              introduces the two people; never receives audio or transcripts
test                logic tests, real calls, and the measurement
```

To save space, only what is needed to run the app is kept installed. Run `npm install` first if you want to build or test, and `npm prune --omit=dev` afterwards to shrink it again.

`npm test` runs the logic tests, `npm run test:calls` runs real calls between two Chrome browsers, and `npm run measure` repeats the measurement in [EVALUATION.md](EVALUATION.md).

**Optional second reader.** With `ANTHROPIC_API_KEY` set, Claude also reads the written words to flag missed or doubtful instructions. The app works without it, and the join screen says when it is on. This path has only been tested with a stand-in, not a live key.

## Limits

- English only. Hindi and Telugu were tried and left out; the reasons are in the evaluation.
- It finds doses, warnings and follow-ups, not every kind of important sentence.
- Two people per call, in Chrome or Edge. Safari and Firefox are untested.
- It is a student prototype, not a certified medical device. Use pretend patients until it has had clinical, privacy and security review.
