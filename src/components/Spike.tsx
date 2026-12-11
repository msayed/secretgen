import { useState } from 'react';

export default function Spike() {
  const [n, setN] = useState(0);
  return (
    <button type="button" onClick={() => setN(n + 1)}>
      clicks: {n}
    </button>
  );
}
