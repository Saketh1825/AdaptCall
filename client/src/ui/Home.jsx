import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Icon, Logo } from './parts.jsx';

export default function Home() {
  const nav = useNavigate(), [link, setLink] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false);

  const start = async () => {
    setBusy(true); setError('');
    try {
      const r = await fetch('/api/rooms', { method: 'POST' });
      if (!r.ok) throw new Error(r.status === 429 ? 'Too many calls started. Wait a minute and try again.' : 'The call could not be started. Try again.');
      const { room, hostKey } = await r.json();
      localStorage.setItem(`oriel:host:${room}`, hostKey);
      nav(`/c/${room}?as=host`);
    } catch (e) { setError(e instanceof TypeError ? 'Oriel cannot be reached. Check your internet and try again.' : e.message); setBusy(false); }
  };
  const join = (e) => {
    e.preventDefault();
    const id = link.trim().match(/([a-z0-9]{12})\/?(?:\?.*)?$/i)?.[1]?.toLowerCase();
    if (id) nav(`/c/${id}`); else setError('Paste the whole link, or the 12 characters at the end of it.');
  };

  return (
    <main className="home">
      <header className="bar"><Logo /><Link to="/cards">Saved cards</Link></header>
      <section>
        <div className="pitch">
          <h1>Be heard.<br />Every word of it.</h1>
          <p>Oriel is a video call that notices when the network swallows a word, plays it back in your voice, and checks it was understood.</p>
          <button className="main large" onClick={start} disabled={busy}><Icon name="cam" />{busy ? 'Starting…' : 'Start call'}</button>
          <form onSubmit={join} className="row"><input value={link} onChange={(e) => setLink(e.target.value)} placeholder="Or paste a call link" aria-label="Call link" autoComplete="off" /><button>Join</button></form>
          {error && <p className="error" role="alert">{error}</p>}
        </div>
        <figure className="story" aria-label="Example. The words half a tablet are lost, then played back, then understood.">
          <p>Take <span>half a tablet</span> twice a day.</p>
          <ol><li><i />Lost on the network</li><li><i />Played back</li><li><i />Understood</li></ol>
        </figure>
      </section>
    </main>
  );
}
