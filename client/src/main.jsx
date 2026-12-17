import { createRoot } from 'react-dom/client';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import '@fontsource-variable/hanken-grotesk';
import './style.css';
import Home from './ui/Home.jsx';
import Call from './ui/Call.jsx';
import { Cards, OneCard } from './ui/Cards.jsx';
import { Message } from './ui/parts.jsx';

createRoot(document.getElementById('root')).render(
  <BrowserRouter>
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/c/:room" element={<Call />} />
      <Route path="/cards" element={<Cards />} />
      <Route path="/cards/:id" element={<OneCard />} />
      <Route path="*" element={<Message title="This page does not exist" />} />
    </Routes>
  </BrowserRouter>,
);

// Keep the app on the device, so saved cards open without internet.
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  navigator.serviceWorker.register('/sw.js').then(() => navigator.serviceWorker.ready).then((reg) => {
    const send = () => reg.active?.postMessage({ urls: performance.getEntriesByType('resource').map((r) => r.name) });
    if (document.readyState === 'complete') send(); else addEventListener('load', send);
  }).catch(() => {});
}
