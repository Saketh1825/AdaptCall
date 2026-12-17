import { useEffect, useState } from 'react';
import { lines, title } from '../lib/say.js';
import { Icon, Voice } from './parts.jsx';

const FLAG = {
  name: 'Check the medicine name', amounts: 'Two amounts were said', times: 'Two schedules were said', food: 'Before or after food is unclear',
  days: 'Two lengths were said', ai: 'A second check read this differently',
};
const VERDICT = {
  match: ['good', 'Said back correctly'], partial: ['warn', 'Right so far, but something was left out'], mismatch: ['bad', 'Does not match'],
  unclear: ['warn', 'Could not tell. Listen to the answer.'], listen: ['warn', 'Could not read this. Listen to the answer.'], unsure: ['bad', 'They said they are not sure'], reading: ['', 'Reading the answer…'],
};

/** For the person giving instructions: approve, share, then check each one was understood. */
export default function KeyPoints({ s, call }) {
  const [text, setText] = useState('');
  const add = (e) => { e.preventDefault(); call.addPoint(text); setText(''); };
  const points = [...s.points].sort((a, b) => (a.status === 'agreed') - (b.status === 'agreed')); // what needs you comes first
  return (
    <>
      <div className="scroll">
        <Speech s={s} />
        {s.startedAt && <HeardLine s={s} />}
        {!points.length && <p className="hint">Speak as usual. Doses, warnings and follow-ups appear here for you to approve. Nothing is shared until you do.</p>}
        <div className="points">{points.map((p) => <Point key={p.id} p={p} s={s} call={call} />)}</div>
      </div>
      <form className="row" onSubmit={add}><input value={text} onChange={(e) => setText(e.target.value)} placeholder="Add a point by typing" aria-label="Add a point by typing" maxLength={400} /><button disabled={!text.trim()} aria-label="Add"><Icon name="plus" size={20} /></button></form>
    </>
  );
}

function Speech({ s: { speech: { status, progress }, mic } }) {
  if (!mic) return <p className="notice">Your microphone is off.</p>;
  if (status === 'failed') return <p className="notice">Speech recognition could not start on this device. Calls and recovery still work. Type key points below.</p>;
  if (status !== 'loading') return null;
  return <div className="loading" role="status">Getting speech recognition ready. You can already talk.<progress value={progress || undefined} max="1" /></div>;
}

/** The last minute of your voice: where they heard you, where they did not, and what was repaired. */
function HeardLine({ s }) {
  const [, tick] = useState(0);
  useEffect(() => { const id = setInterval(() => tick((n) => n + 1), 1000); return () => clearInterval(id); }, []);
  const span = 60_000, end = performance.timeOrigin + performance.now(), x = (t) => Math.max(0, Math.min(100, ((t - end + span) / span) * 100));
  const gaps = s.theirGaps.filter((g) => g.to > end - span && g.state !== 'silence'), fixed = gaps.filter((g) => g.state === 'heard').length;
  const bar = (key, from, to, cls) => <rect key={key} x={x(from)} width={Math.max(0.6, x(to) - x(from))} y="0" height="10" className={cls} />;
  return (
    <div className="heard">
      <svg viewBox="0 0 100 10" preserveAspectRatio="none" role="img" aria-label={`Last minute: ${gaps.length - fixed} parts missed, ${fixed} played back`}>
        {s.captions.filter((c) => c.who === 'me' && !c.typed && c.t1 > end - span).map((c) => bar(c.id, c.t0, c.t1, 'spoken'))}
        {gaps.map((g) => bar(g.id, g.from, g.to, g.state === 'heard' ? 'fixed' : 'missed'))}
      </svg>
      <p><span><i className="spoken" />Heard</span><span><i className="missed" />Missed</span><span><i className="fixed" />Played back</span></p>
    </div>
  );
}

function Point({ p, s, call }) {
  const [draft, setDraft] = useState(null), name = s.peer?.name ?? 'They', [first, ...rest] = lines(p), agreed = p.status === 'agreed';
  if (draft !== null) return (
    <form className="point" onSubmit={(e) => { e.preventDefault(); call.editPoint(p.id, draft); setDraft(null); }}>
      <label>Write it the way you would say it<textarea autoFocus rows={3} value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={400} /></label>
      <div className="row"><button className="main" disabled={!draft.trim()}>Save</button><button type="button" className="quiet" onClick={() => setDraft(null)}>Cancel</button></div>
    </form>
  );
  return (
    <article className={`point ${p.kind} ${agreed ? '' : 'found'}`}>
      <header><h3>{title(p)}</h3><button className="icon" onClick={() => setDraft(p.quote)} aria-label="Edit" title="Edit"><Icon name="edit" size={17} /></button><button className="icon" onClick={() => call.removePoint(p.id)} aria-label="Remove" title="Remove"><Icon name="x" size={17} /></button></header>
      <p className="big">{first}</p>
      {rest.length > 0 && <ul>{rest.map((l) => <li key={l}>{l}</li>)}</ul>}
      {!agreed && p.quote !== first && <p className="quote">“{p.quote}”</p>}
      {p.heard !== 'yes' && <p className={`tag ${p.heard === 'missed' ? 'warn' : 'good'}`}>{name} missed “{p.lostWords}”{p.heard === 'recovered' && ', then heard it played back'}</p>}
      {!agreed && p.slots?.flags.map((f) => <p key={f} className="tag warn">{FLAG[f]}</p>)}
      {!agreed ? <button className="main" onClick={() => call.approvePoint(p.id)}>Correct, share it</button> : <Understanding p={p} s={s} call={call} name={name} />}
    </article>
  );
}

function Understanding({ p, s, call, name }) {
  if (p.understood === 'yes') return <p className="tag good"><Icon name="check" size={18} />Understood</p>;
  if (p.understood === 'asked') return <p className="tag" role="status">Waiting for {name} to say it back</p>;
  if (p.understood !== 'answered' || !p.answer) return <button className="main" disabled={s.phase !== 'live'} onClick={() => call.askPoint(p.id)}>{p.understood === 'again' ? 'Ask again' : 'Check they understood'}</button>;
  const { verdict, notes, text, voice } = p.answer, [tone, label] = VERDICT[verdict], right = verdict === 'match';
  return (
    <div className={`answer ${tone}`} role="status">
      <b>{label}</b>
      {notes.map((n) => <p key={n}>{n}</p>)}
      {text && <p className="quote">“{text}”</p>}
      <Voice blob={voice} label="Listen" />
      {verdict !== 'reading' && <div className="row"><button className={right ? 'main' : ''} onClick={() => call.settlePoint(p.id, true)}>They understood</button><button className={right ? '' : 'main'} onClick={() => call.settlePoint(p.id, false)}>Explain again</button></div>}
    </div>
  );
}
