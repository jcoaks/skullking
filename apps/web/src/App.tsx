import { MotionConfig } from 'motion/react';
import { Route, Routes } from 'react-router';
import { Home } from './screens/Home';
import { RoomPage } from './screens/RoomPage';
import { Deck, Rules } from './screens/Rules';

export function App() {
  return (
    <MotionConfig reducedMotion="user">
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/reglas" element={<Rules />} />
        <Route path="/reglas/mazo" element={<Deck />} />
        <Route path="/sala/:code" element={<RoomPage />} />
        <Route path="*" element={<Home />} />
      </Routes>
    </MotionConfig>
  );
}
