import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { lost } from '../lib/gaps.js';
import { question } from '../lib/say.js';
import Lobby from './Lobby.jsx';
import KeyPoints from './KeyPoints.jsx';
import { Icon, Logo, PointCard, Video } from './parts.jsx';

const ENDED = {
  left: 'The other person left the call', replaced: 'This call is open in another tab', full: 'Someone else is already in this call',
  'not-found': 'This call link has expired or is wrong', 'bad-key': 'This call belongs to someone else', 'bad-request': 'This call could not be opened',
};
const LINE = { full: 'Good connection', light: 'Weak connection', voice: 'Very weak: voice only' };

export default function Call() {
  const { room } = useParams(), [q] = useSearchParams(), [call, setCall] = useState(null);
  const hostKey = q.get('as') === 'host' ? localStorage.getItem(`oriel:host:${room}`) : null;
  useEffect(() => { if (call && window.testCall) window.testCall.call = call; /* only the tests set this */ return () => call?.destroy(); }, [call]);
  return call ? <InCall call={call} room={room} /> : <Lobby room={room} hostKey={hostKey} onReady={setCall} />;
}

function InCall({ call, room }) {
  const s = useSyncExternalStore(call.subscribe, call.get), [tab, setTab] = useState('points');
  if (s.phase === 'ended') return <Summary s={s} id={`${room}-${s.role}`} />;
  const host = s.role === 'host', waiting = s.phase === 'waiting', novideo = !s.peer?.cam || s.peer?.tier === 'voice';
  return (
    <main className="call">
      <section className="stage" aria-label="Video">
        {waiting ? (host ? <Invite room={room} /> : <p className="wait">Waiting for {s.peer?.name ?? 'the other person'}</p>)
          : novideo ? <div className="wait"><span className="avatar">{s.peer?.name?.[0]?.toUpperCase()}</span>{s.peer?.cam ? 'Video is paused to protect the voice' : 'Camera is off'}</div>
            : s.remoteVideo && <Video stream={s.remoteVideo} className="remote" />}
        {!waiting && <p className="who"><b>{s.peer?.name}</b><Clock from={s.startedAt} /><span className={`line ${s.phase === 'live' ? s.tier : 'voice'}`}><i />{s.phase === 'live' ? LINE[s.tier] : 'Reconnecting'}</span></p>}
        {s.cam && <Video stream={s.local} className="self mirror" />}
        <div className="lower"><Banner s={s} call={call} /><Subtitle s={s} /></div>
      </section>
      <Controls s={s} call={call} />
      <aside className="panel">
        <div className="tabs" role="tablist">
          {[['points', host ? 'Key points' : 'Remember'], ['words', 'Transcript']].map(([id, label]) => <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}>{label}{id === 'points' && s.points.length > 0 && <small>{s.points.length}</small>}</button>)}
        </div>
        {tab === 'words' ? <Transcript s={s} call={call} /> : host ? <KeyPoints s={s} call={call} />
          : <div className="scroll">{s.points.length ? <div className="points">{s.points.map((p) => <PointCard key={p.id} p={p} />)}</div> : <p className="hint">Important instructions appear here once {s.peer?.name ?? 'the other person'} confirms them. They are saved on this device.</p>}</div>}
      </aside>
      {s.ask && <Ask s={s} call={call} />}
    </main>
  );
}

function Clock({ from }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(id); }, []);
  const t = Math.max(0, Math.floor((now - (from ?? now)) / 1000));
  return <time>{Math.floor(t / 60)}:{String(t % 60).padStart(2, '0')}</time>;
}

function Banner({ s, call }) {
  let kind = 'warn', body;
  if (s.phase === 'reconnecting') body = <><b>Connection lost. Joining you again…</b><span>Keep talking, it will be played to them.</span></>;
  else if (s.catchup) [kind, body] = ['good', <><Icon name="wave" /><b>Playing what you missed</b><span className="count">{s.catchup.seconds}s</span><button onClick={() => call.skipReplay?.()}>Skip</button></>];
  else if (s.missing && s.phase === 'live') body = <b>You are missing words. They will be played back.</b>;
  else if (s.peer?.catching) [kind, body] = ['good', <><b>{s.peer.name} is catching up</b><span>Pause for a moment</span></>];
  return <div role="status">{body && <div className={`banner ${kind}`}>{body}</div>}</div>;
}

/** The latest sentence, over the video, for as long as it takes to read. */
function Subtitle({ s }) {
  const last = s.captions.at(-1), [shown, setShown] = useState(null);
  useEffect(() => {
    if (!last) return;
    setShown(last.id);
    const id = setTimeout(() => setShown(null), 3000 + last.text.length * 60);
    return () => clearTimeout(id);
  }, [last?.id]);
  return last && shown === last.id ? <p className="subtitle"><b>{last.who === 'me' ? 'You' : s.peer?.name}</b>{last.text}</p> : null;
}

function Controls({ s, call }) {
  const [menu, setMenu] = useState(false);
  const rehearse = (fn) => () => { fn(); setMenu(false); };
  return (
    <div className="controls">
      <button className={s.mic ? '' : 'off'} onClick={() => call.setMic(!s.mic)} disabled={!call.audio}><Icon name={s.mic ? 'mic' : 'micOff'} /><span>{s.mic ? 'Mute' : 'Unmute'}</span></button>
      <button className={s.cam ? '' : 'off'} onClick={() => call.setCam(!s.cam)} disabled={!call.video}><Icon name={s.cam ? 'cam' : 'camOff'} /><span>{s.cam ? 'Stop video' : 'Start video'}</span></button>
      {s.phase !== 'waiting' && (
        <div className="menuwrap">
          <button aria-expanded={menu} onClick={() => setMenu(!menu)}><Icon name="wave" /><span>Test line</span></button>
          {menu && <div className="menu"><p>Really cuts your side of the call, to show recovery working.</p><button onClick={rehearse(() => call.dropVoice(3000))}>Lose my voice for 3 seconds</button><button onClick={rehearse(() => call.dropConnection(8000))}>Disconnect for 8 seconds</button></div>}
        </div>
      )}
      <button className="end" onClick={() => call.hangUp()}><Icon name="end" /><span>End call</span></button>
    </div>
  );
}

function Invite({ room }) {
  const link = `${location.origin}/c/${room}`, [done, setDone] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(link); setDone(true); setTimeout(() => setDone(false), 2000); } catch { /* the link can still be selected by hand */ }
  };
  return (
    <div className="invite">
      <h1>Invite one person</h1>
      <p>Send them this link. The call begins when they open it.</p>
      <div className="row"><input readOnly value={link} aria-label="Call link" onFocus={(e) => e.target.select()} /><button className="main" onClick={copy}><Icon name={done ? 'check' : 'copy'} size={18} />{done ? 'Copied' : 'Copy'}</button></div>
      <a target="_blank" rel="noreferrer" href={`https://wa.me/?text=${encodeURIComponent(`Join my call: ${link}`)}`}>Send on WhatsApp</a>
    </div>
  );
}

/** Every word, with the ones the listener missed clearly marked. */
function Transcript({ s, call }) {
  const box = useRef(null), [text, setText] = useState(''), last = s.captions.at(-1)?.id;
  useEffect(() => { box.current.scrollTop = box.current.scrollHeight; }, [last]);
  const mark = (c) => {
    if (!c.words?.length) return c.text;
    const gaps = c.who === 'me' ? s.theirGaps : s.myGaps, hit = (w, ...states) => lost(w.t0, w.t1, gaps.filter((g) => states.includes(g.state)));
    return c.words.map((w, i) => {
      const cls = hit(w, 'heard') ? 'back' : hit(w, 'missed', 'skipped', 'text') ? 'lost' : null;
      return cls ? <mark key={i} className={cls} title={cls === 'back' ? 'Missed, then played back' : 'Missed'}>{w.text}</mark> : w.text;
    });
  };
  const send = (e) => { e.preventDefault(); call.sendText(text); setText(''); };
  return (
    <>
      <div className="scroll lines" ref={box}>
        {!s.captions.length && <p className="hint">Words appear here as they are spoken.</p>}
        {s.captions.map((c) => <p key={c.id} className={c.who}><b>{c.who === 'me' ? 'You' : s.peer?.name}</b><span>{mark(c)}</span></p>)}
      </div>
      <form className="row" onSubmit={send}><input value={text} onChange={(e) => setText(e.target.value)} placeholder="Type a message" aria-label="Type a message" maxLength={500} /><button disabled={!text.trim()}>Send</button></form>
    </>
  );
}

/** One question, answered out loud in the person's own words. */
function Ask({ s, call }) {
  const ref = useRef(null), [typing, setTyping] = useState(!s.mic), [text, setText] = useState(''), [quiet, setQuiet] = useState(false);
  useEffect(() => { ref.current.showModal(); }, []);
  const p = s.points.find((x) => x.id === s.ask.pointId) ?? { kind: 'note' };
  return (
    <dialog ref={ref} aria-label="Say it back" onCancel={(e) => e.preventDefault()}>
      <p className="hint">{s.peer?.name} wants to be sure they were clear</p>
      <h2>{question(p)}</h2>
      {quiet && <p className="notice" role="alert">We did not hear anything. Please try again.</p>}
      {typing ? (
        <form onSubmit={(e) => { e.preventDefault(); call.typeAnswer(text); }}>
          <textarea autoFocus value={text} onChange={(e) => setText(e.target.value)} rows={3} maxLength={500} aria-label="Your answer" />
          <button className="main" disabled={!text.trim()}>Send answer</button>
        </form>
      ) : s.recording ? <button className="talk on" onClick={() => setQuiet(!call.finishAnswer())}><Icon name="stop" size={34} />Done speaking</button>
        : <button className="talk" onClick={() => { setQuiet(false); call.startAnswer(); }}><Icon name="mic" size={34} />Speak your answer</button>}
      {!s.recording && <div className="row">{!typing && <button className="quiet" onClick={() => setTyping(true)}>Type instead</button>}<button className="quiet" onClick={() => call.unsure()}>I am not sure</button></div>}
    </dialog>
  );
}

function Summary({ s, id }) {
  const points = s.points.filter((p) => p.status === 'agreed'), unsure = points.filter((p) => p.understood !== 'yes').length;
  const note = !points.length ? (s.startedAt ? 'No instructions were agreed in this call.' : '')
    : s.role === 'guest' ? 'Saved on this device. It opens without internet.'
      : unsure ? `${unsure} of ${points.length} not confirmed as understood.` : 'Everything was confirmed as understood.';
  return (
    <main className="page">
      <header className="bar"><Logo /></header>
      <div><h1>{ENDED[s.reason] ?? 'Call ended'}</h1><p className="hint">{note}</p></div>
      <div className="points">{points.map((p) => <PointCard key={p.id} p={p} />)}</div>
      <div className="row">{points.length > 0 && <Link className="button main" to={`/cards/${id}`}>Open saved card</Link>}<Link className="button" to="/">Back to start</Link></div>
    </main>
  );
}
