import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { lines, title } from '../lib/say.js';

const PATHS = {
  mic: <><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></>,
  micOff: <><path d="M9 9v2a3 3 0 0 0 5 2.2M15 10V6a3 3 0 0 0-5.7-1.3M5 11a7 7 0 0 0 11.5 5.3M19 11a7 7 0 0 1-.5 2.6M12 18v3M4 4l16 16" /></>,
  cam: <><rect x="3" y="6" width="12" height="12" rx="3" /><path d="m15 11 6-3v8l-6-3" /></>,
  camOff: <><path d="M10 6h2a3 3 0 0 1 3 3v2l6-3v8l-3-1.5M15 15a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V9a3 3 0 0 1 2-2.8M4 4l16 16" /></>,
  end: <path d="M3 14c5-5.5 13-5.5 18 0l-2.5 2.5-3.5-1.5v-2.5a12 12 0 0 0-6 0V15l-3.5 1.5z" />,
  play: <path d="M8 5v14l11-7z" />, stop: <rect x="7" y="7" width="10" height="10" rx="1" />,
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />, x: <path d="M6 6l12 12M18 6 6 18" />, edit: <path d="M4 20h4L19 9l-4-4L4 16zM13 7l4 4" />,
  copy: <><rect x="8" y="8" width="12" height="12" rx="2" /><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" /></>,
  wave: <path d="M4 10v4M8 6v12M12 9v6M16 4v16M20 10v4" />, back: <path d="M15 5l-7 7 7 7" />, plus: <path d="M12 5v14M5 12h14" />,
};
export const Icon = ({ name, size = 22 }) => <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{PATHS[name]}</svg>;

export const Logo = () => <Link to="/" className="logo"><img src="/icon.svg" alt="" width="32" height="32" />Oriel</Link>;

export const Message = ({ title: heading, children }) => <main className="page"><header className="bar"><Logo /></header><h1>{heading}</h1>{children}<Link className="button main" to="/">Back to start</Link></main>;

export function Video({ stream, ...rest }) {
  const ref = useRef(null);
  useEffect(() => { if (ref.current.srcObject !== stream) ref.current.srcObject = stream; }, [stream]);
  return <video ref={ref} autoPlay playsInline muted {...rest} />;
}

/** Plays a saved voice clip; one tap starts, another stops. */
export function Voice({ blob, label }) {
  const [on, setOn] = useState(false), ref = useRef(null);
  useEffect(() => () => ref.current?.pause(), []);
  if (!blob) return null;
  const toggle = () => {
    if (on) return ref.current.pause();
    const url = URL.createObjectURL(blob), a = (ref.current = new Audio(url));
    a.onended = a.onpause = () => { setOn(false); URL.revokeObjectURL(url); };
    a.play().then(() => setOn(true)).catch(() => {});
  };
  return <button type="button" className="quiet" onClick={toggle}><Icon name={on ? 'stop' : 'play'} size={18} />{on ? 'Stop' : label}</button>;
}

/** An agreed instruction, as the listener sees it. */
export function PointCard({ p }) {
  const [first, ...rest] = lines(p);
  return (
    <article className={`point ${p.kind}`}>
      <h3>{title(p)}</h3>
      <p className="big">{first}</p>
      {rest.length > 0 && <ul>{rest.map((l) => <li key={l}>{l}</li>)}</ul>}
      <footer><Voice blob={p.voice} label="Hear it" />{p.understood === 'yes' && <span className="ok"><Icon name="check" size={18} />Explained back correctly</span>}</footer>
    </article>
  );
}
