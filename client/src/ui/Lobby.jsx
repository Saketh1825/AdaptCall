import { useEffect, useRef, useState } from 'react';
import { CallSession } from '../call/session.js';
import { Logo, Message, Video } from './parts.jsx';

const PROBLEM = {
  insecure: 'The browser turned the camera off because this address is not secure. Open a link that starts with https.',
  blocked: 'Camera and microphone are blocked. Allow them in your browser, then reload. You can also join to listen and type.',
  noMic: 'No microphone was found. You can still listen and type.',
};

/** One secret per person and call, so a reload gets the same seat back. */
const secretFor = (key) => {
  if (!localStorage.getItem(key)) localStorage.setItem(key, crypto.randomUUID());
  return localStorage.getItem(key);
};

async function openDevices() {
  if (!navigator.mediaDevices) return { problem: 'insecure', stream: new MediaStream() };
  const audio = { echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video = { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' };
  let blocked = false;
  for (const want of [{ audio, video }, { audio }, { video }]) {
    try { return { problem: want.audio ? null : 'noMic', stream: await navigator.mediaDevices.getUserMedia(want) }; } catch (e) { blocked ||= e.name === 'NotAllowedError'; }
  }
  return { problem: blocked ? 'blocked' : 'noMic', stream: new MediaStream() };
}

/** Camera and voice are ready before anyone joins, so nobody is met with a blank screen. */
export default function Lobby({ room, hostKey, onReady }) {
  const [media, setMedia] = useState(null), [config, setConfig] = useState(null), [gone, setGone] = useState(null), [busy, setBusy] = useState(false);
  const [name, setName] = useState(() => localStorage.getItem('oriel:name') ?? ''), [careful, setCareful] = useState(false), used = useRef(false);

  useEffect(() => {
    let left = false, mine;
    const stop = () => mine?.stream.getTracks().forEach((t) => t.stop());
    openDevices().then((m) => { mine = m; if (left) stop(); else setMedia(m); });
    fetch(`/api/config?room=${room}`).then(async (r) => (r.ok ? setConfig(await r.json()) : setGone('This call link has expired or is wrong')), () => setGone('Oriel cannot be reached. Check your internet.'));
    return () => { left = true; if (!used.current) stop(); };
  }, [room]);

  if (gone) return <Message title={gone} />;
  const join = async (e) => {
    e.preventDefault();
    setBusy(true); used.current = true;
    localStorage.setItem('oriel:name', name.trim());
    const call = new CallSession({ room, hostKey, secret: secretFor(`oriel:me:${room}:${hostKey ? 'host' : 'guest'}`), name: name.trim(), model: careful ? 'careful' : 'fast', stream: media.stream, config });
    await call.start();
    onReady(call);
  };
  return (
    <main className="lobby">
      <header className="bar"><Logo /></header>
      <section>
        <div className="preview">{media?.stream.getVideoTracks()[0] ? <Video stream={media.stream} className="mirror" /> : <p>{media ? 'Camera is off' : 'Opening your camera…'}</p>}{media && !media.problem && <Meter stream={media.stream} />}</div>
        <form onSubmit={join}>
          <h1>Ready to {hostKey ? 'start' : 'join'}?</h1>
          {media?.problem ? <p className="notice">{PROBLEM[media.problem]}</p> : <p className="hint">Say something. The bars under your picture should move.</p>}
          <label>Your name<input value={name} onChange={(e) => setName(e.target.value)} maxLength={50} required autoComplete="name" /></label>
          {hostKey && <label className="check"><input type="checkbox" checked={careful} onChange={(e) => setCareful(e.target.checked)} /><span>Higher accuracy<small>Larger speech model for strong accents. Needs a faster computer and a one-time 250 MB download, instead of 80 MB.</small></span></label>}
          <button className="main large" disabled={!media || !config || !name.trim() || busy}>{busy ? 'Getting ready…' : hostKey ? 'Start call' : 'Join call'}</button>
          <p className="hint small">Your voice is never stored on our server. Your device remembers the last 10 minutes to repair dropouts, then forgets.{config?.ai && ' In this call, written words are also sent to Claude, an AI service, to double-check instructions.'}</p>
        </form>
      </section>
    </main>
  );
}

function Meter({ stream }) {
  const ref = useRef(null);
  useEffect(() => {
    const ctx = new AudioContext(), an = ctx.createAnalyser(), data = new Float32Array(1024);
    an.fftSize = 1024; ctx.createMediaStreamSource(new MediaStream([stream.getAudioTracks()[0]])).connect(an);
    const wake = () => ctx.resume(); addEventListener('pointerdown', wake);
    const id = setInterval(() => { an.getFloatTimeDomainData(data); ref.current?.style.setProperty('--v', Math.min(1, Math.sqrt(data.reduce((a, x) => a + x * x, 0) / 1024) * 8)); }, 70);
    return () => { clearInterval(id); removeEventListener('pointerdown', wake); ctx.close(); };
  }, [stream]);
  return <div className="meter" ref={ref} aria-hidden="true"><i /><i /><i /><i /><i /></div>;
}
