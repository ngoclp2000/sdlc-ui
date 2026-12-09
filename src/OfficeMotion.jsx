import React, { useEffect, useState } from 'react';

const key = 'orbit:office-motion';
const query = '(prefers-reduced-motion: reduce)';
const modes = { system: 'Theo hệ thống', on: 'Bật hoạt ảnh', off: 'Tắt hoạt ảnh' };

function savedMotion() {
  try {
    const saved = localStorage.getItem(key);
    if (Object.hasOwn(modes, saved)) return saved;
  } catch {
    // The preference can still be changed for the current window.
  }
  return 'system';
}

export function useOfficeMotion() {
  const [mode, setMode] = useState(savedMotion);
  const [reduced, setReduced] = useState(() => matchMedia(query).matches);

  useEffect(() => {
    const media = matchMedia(query);
    const systemChanged = () => setReduced(media.matches);
    const savedChanged = (event) => { if (event.key === key || event.key === null) setMode(savedMotion()); };
    media.addEventListener('change', systemChanged);
    window.addEventListener('storage', savedChanged);
    return () => {
      media.removeEventListener('change', systemChanged);
      window.removeEventListener('storage', savedChanged);
    };
  }, []);

  function choose(next) {
    setMode(next);
    try { localStorage.setItem(key, next); } catch { /* Keep the choice for the current window. */ }
  }

  return { mode, choose, animated: mode === 'on' || (mode === 'system' && !reduced), reduced };
}

export function OfficeMotionControl({ motion }) {
  return <select className="office-motion" aria-label="Chuyển động văn phòng" value={motion.mode}
    title={motion.mode === 'system' && motion.reduced ? 'Hệ thống đang giảm chuyển động' : 'Chuyển động văn phòng'}
    onChange={(event) => motion.choose(event.target.value)}>
    {Object.entries(modes).map(([mode, text]) => <option key={mode} value={mode}>{text}</option>)}
  </select>;
}
