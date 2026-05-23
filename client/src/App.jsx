import { Routes, Route } from 'react-router-dom';
import Home from './pages/Home';
import Call from './pages/Call';

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/call/:roomId" element={<Call />} />
    </Routes>
  );
}
