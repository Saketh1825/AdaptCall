import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { deleteCard, getCard, listCards } from '../lib/cards.js';
import { title } from '../lib/say.js';
import { Icon, Logo, Message, PointCard } from './parts.jsx';

const day = (c) => new Date(c.startedAt ?? c.savedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });

export function Cards() {
  const [cards, setCards] = useState(null);
  useEffect(() => { listCards().then(setCards, () => setCards([])); }, []);
  return (
    <main className="page">
      <header className="bar"><Logo /></header>
      <h1>Saved cards</h1>
      {cards?.length === 0 && <p className="hint">Nothing here yet. What you agree in a call is saved on this device and opens without internet.</p>}
      <ul className="cardlist">{cards?.map((c) => <li key={c.id}><Link to={`/cards/${c.id}`}><b>{(c.role === 'guest' ? c.from : c.to) ?? 'Call'}</b><span>{day(c)}</span><em>{c.points.map(title).join(', ')}</em></Link></li>)}</ul>
    </main>
  );
}

export function OneCard() {
  const { id } = useParams(), nav = useNavigate(), [card, setCard] = useState(undefined);
  useEffect(() => { getCard(id).then((c) => setCard(c ?? null), () => setCard(null)); }, [id]);
  if (card === undefined) return null;
  if (!card) return <Message title="This card is not on this device" />;
  const remove = async () => { if (confirm('Delete this card from this device?')) { await deleteCard(id); nav('/cards'); } };
  return (
    <main className="page">
      <header className="bar"><Link to="/cards" className="backlink"><Icon name="back" />Saved cards</Link></header>
      <div><h1>What to remember</h1><p className="hint">From {card.from ?? 'your call'}, {day(card)}. Opens without internet.</p></div>
      <div className="points">{card.points.map((p) => <PointCard key={p.id} p={p} />)}</div>
      <div className="row"><button onClick={() => print()}>Print</button><button className="quiet" onClick={remove}>Delete</button></div>
    </main>
  );
}
