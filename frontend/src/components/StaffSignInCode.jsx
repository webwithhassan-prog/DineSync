import { useEffect, useState } from 'react';
import api from '../services/api';

// What this restaurant's staff type in the "Restaurant code" box when they sign in.
export default function StaffSignInCode() {
  const [code, setCode] = useState(null);
  useEffect(() => { api.get('/public/restaurant').then(({ data }) => setCode(data.code)).catch(() => {}); }, []);
  if (code === null) return null;
  return <p className="ds-code-line">{code ? <>Restaurant code for signing in: <code>{code}</code></> : 'Your staff leave the restaurant code empty when they sign in.'}</p>;
}
