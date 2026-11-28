import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { io } from 'socket.io-client';
import { api, API, money } from './api';
import { useAuth } from './AuthContext';

// Countdown driven by the server clock offset, so every viewer sees the same time.
function useRemaining(endTime, offset = 0) {
  const calc = () => new Date(endTime).getTime() - (Date.now() + offset);
  const [ms, setMs] = useState(calc);
  useEffect(() => { const t = setInterval(() => setMs(calc()), 500); return () => clearInterval(t); });
  return ms;
}
function Timer({ endTime, offset, ended }) {
  const ms = useRemaining(endTime, offset);
  if (ended || ms <= 0) return <span className="time over">Ended</span>;
  const s = Math.floor(ms / 1000), d = Math.floor(s / 86400);
  const p = (n) => String(n).padStart(2, '0');
  const txt = `${d ? d + 'd ' : ''}${p(Math.floor((s % 86400) / 3600))}:${p(Math.floor((s % 3600) / 60))}:${p(s % 60)}`;
  return <span className={'time' + (ms < 60000 ? ' hot' : '')}>{txt}</span>;
}
const Img = ({ src, title }) => src ? <img src={src} alt={title} /> : <div className="noimg">{title?.[0]}</div>;

export function Home() {
  const [data, setData] = useState({ auctions: [], categories: [] });
  const [f, setF] = useState({ q: '', category: '', status: 'active' });
  const [err, setErr] = useState('');
  useEffect(() => {
    const qs = new URLSearchParams(Object.entries(f).filter(([, v]) => v)).toString();
    api('/auctions?' + qs).then((d) => setData({ ...d, off: d.serverTime - Date.now() })).catch((e) => setErr(e.message));
  }, [f]);
  return (<>
    <section className="hero"><h1>Bid live. Win at the last second.</h1><p>Every bid updates for everyone instantly, and the server decides the winner when the clock hits zero.</p></section>
    <div className="filters">
      <input placeholder="Search items" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} />
      <select value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>
        <option value="">All categories</option>{data.categories.map((c) => <option key={c}>{c}</option>)}
      </select>
      <select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}>
        <option value="active">Live now</option><option value="ended">Ended</option><option value="">All</option>
      </select>
    </div>
    {err && <p className="error">{err}</p>}
    <div className="grid">
      {data.auctions.map((a) => (
        <Link to={'/auction/' + a._id} className="card" key={a._id}>
          <Img src={a.imageUrl} title={a.title} />
          <div className="body"><small>{a.category}</small><h3>{a.title}</h3>
            <div className="row"><b>{money(a.currentBid)}</b><Timer endTime={a.endTime} offset={data.off} ended={a.status === 'ended'} /></div></div>
        </Link>))}
    </div>
    {!data.auctions.length && !err && <p className="empty">No auctions match. Try another filter.</p>}
  </>);
}

export function AuthForm({ mode }) {
  const { login, register } = useAuth();
  const nav = useNavigate();
  const [f, setF] = useState({ name: '', email: '', password: '', role: 'bidder' });
  const [err, setErr] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const submit = async (e) => {
    e.preventDefault(); setErr('');
    try { mode === 'login' ? await login(f.email, f.password) : await register(f); nav('/'); } catch (x) { setErr(x.message); }
  };
  return (
    <div className="panel narrow"><h2>{mode === 'login' ? 'Log in' : 'Create your account'}</h2>
      <div className="stack">
        {mode === 'register' && <input placeholder="Full name" value={f.name} onChange={set('name')} />}
        <input placeholder="Email" type="email" value={f.email} onChange={set('email')} />
        <input placeholder="Password (6+ characters)" type="password" value={f.password} onChange={set('password')} />
        {mode === 'register' && <select value={f.role} onChange={set('role')}><option value="bidder">I want to bid</option><option value="seller">I want to sell</option></select>}
        {err && <p className="error">{err}</p>}
        <button className="btn" onClick={submit}>{mode === 'login' ? 'Log in' : 'Sign up'}</button>
      </div>
    </div>);
}

export function Detail() {
  const { id } = useParams();
  const { user } = useAuth();
  const [a, setA] = useState(null);
  const [bids, setBids] = useState([]);
  const [off, setOff] = useState(0);
  const [amt, setAmt] = useState('');
  const [msg, setMsg] = useState({ t: '', ok: false });
  useEffect(() => {
    api('/auctions/' + id).then((d) => { setA(d.auction); setOff(d.serverTime - Date.now()); }).catch((e) => setMsg({ t: e.message }));
    api(`/auctions/${id}/bids`).then(setBids).catch(() => {});
    const s = io(API);
    s.on('connect', () => s.emit('join', id));
    s.on('bid:new', (b) => { setA((p) => p && { ...p, currentBid: b.amount, highestBidder: { name: b.bidder } }); setBids((p) => [b, ...p.filter((x) => x.id !== b.id)]); });
    s.on('auction:ended', (e) => setA((p) => p && { ...p, status: 'ended', winner: e.winner ? { name: e.winner } : null, finalPrice: e.finalPrice }));
    return () => { s.emit('leave', id); s.disconnect(); };
  }, [id]);
  if (!a) return <p className="empty">{msg.t || 'Loading…'}</p>;
  const ended = a.status === 'ended';
  const place = async () => {
    setMsg({ t: '' });
    try { await api(`/auctions/${id}/bids`, { method: 'POST', body: { amount: Number(amt) } }); setAmt(''); setMsg({ t: 'Bid placed. You are in the lead.', ok: true }); }
    catch (e) { setMsg({ t: e.message }); }
  };
  return (
    <div className="detail">
      <div><Img src={a.imageUrl} title={a.title} /><h2>{a.title}</h2><small>{a.category} · sold by {a.seller?.name}</small><p>{a.description}</p></div>
      <div className="panel">
        <div className="label">Current bid</div><div className="big">{money(a.currentBid)}</div>
        <div className="muted">{a.highestBidder ? `Leading: ${a.highestBidder.name}` : `No bids yet. Starting price ${money(a.startingPrice)}`}</div>
        <div className="label">Time left</div><div className="bigtime"><Timer endTime={a.endTime} offset={off} ended={ended} /></div>
        {ended ? <div className="won">{a.winner ? `Won by ${a.winner.name} for ${money(a.finalPrice)}` : 'Ended with no bids'}</div>
          : user?.role === 'bidder' ? (<div className="stack">
            <input type="number" placeholder={`More than ${a.currentBid}`} value={amt} onChange={(e) => setAmt(e.target.value)} />
            <button className="btn" onClick={place}>Place bid</button></div>)
          : <p className="muted">{user ? 'Only bidder accounts can place bids.' : <Link to="/login">Log in as a bidder to bid.</Link>}</p>}
        {msg.t && <p className={msg.ok ? 'ok' : 'error'}>{msg.t}</p>}
        <h4>Bid history</h4>
        <ul className="hist">{bids.map((b) => <li key={b.id}><span>{b.bidder}</span><b>{money(b.amount)}</b><small>{new Date(b.createdAt).toLocaleTimeString()}</small></li>)}
          {!bids.length && <li className="muted">No bids yet.</li>}</ul>
      </div>
    </div>);
}

const toLocal = (d) => { const x = new Date(d); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 16); };
export function AuctionForm() {
  const { id } = useParams();
  const nav = useNavigate();
  const [f, setF] = useState({ title: '', description: '', category: '', imageUrl: '', startingPrice: '', endTime: toLocal(Date.now() + 3600e3) });
  const [err, setErr] = useState('');
  useEffect(() => { if (id) api('/auctions/' + id).then(({ auction: a }) => setF({ ...a, endTime: toLocal(a.endTime) })); }, [id]);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const submit = async () => {
    setErr('');
    try {
      const body = { title: f.title, description: f.description, category: f.category, imageUrl: f.imageUrl, startingPrice: Number(f.startingPrice), endTime: new Date(f.endTime).toISOString() };
      const r = await api(id ? '/auctions/' + id : '/auctions', { method: id ? 'PUT' : 'POST', body });
      nav('/auction/' + r._id);
    } catch (e) { setErr(e.message); }
  };
  return (
    <div className="panel narrow"><h2>{id ? 'Edit listing' : 'List an item'}</h2>
      <div className="stack">
        <input placeholder="Item name" value={f.title} onChange={set('title')} />
        <textarea rows="4" placeholder="Description" value={f.description} onChange={set('description')} />
        <input placeholder="Category (e.g. Watches)" value={f.category} onChange={set('category')} />
        <input placeholder="Image URL (optional)" value={f.imageUrl} onChange={set('imageUrl')} />
        <input type="number" placeholder="Starting price (₹)" value={f.startingPrice} onChange={set('startingPrice')} />
        <label className="muted">Auction ends</label><input type="datetime-local" value={f.endTime} onChange={set('endTime')} />
        {err && <p className="error">{err}</p>}
        <button className="btn" onClick={submit}>{id ? 'Save changes' : 'Start auction'}</button>
      </div></div>);
}

export function MyAuctions() {
  const [list, setList] = useState([]);
  const load = () => api('/auctions/mine').then(setList);
  useEffect(() => { load(); }, []);
  const del = async (id) => { if (confirm('Delete this listing?')) { try { await api('/auctions/' + id, { method: 'DELETE' }); load(); } catch (e) { alert(e.message); } } };
  return (<><h2>My listings</h2>
    <table><thead><tr><th>Item</th><th>Price</th><th>Status</th><th></th></tr></thead><tbody>
      {list.map((a) => <tr key={a._id}><td><Link to={'/auction/' + a._id}>{a.title}</Link></td><td>{money(a.currentBid)}</td>
        <td>{a.status === 'ended' ? (a.winner ? 'Sold to ' + a.winner.name : 'Unsold') : 'Live'}</td>
        <td>{!a.highestBidder && a.status === 'active' && <Link to={'/edit/' + a._id}>Edit</Link>} {!a.highestBidder && <button className="ghost" onClick={() => del(a._id)}>Delete</button>}</td></tr>)}
    </tbody></table>{!list.length && <p className="empty">You have not listed anything yet.</p>}</>);
}

export function Admin() {
  const [s, setS] = useState(null);
  const [list, setList] = useState([]);
  const load = () => { api('/admin/stats').then(setS); api('/auctions').then((d) => setList(d.auctions)); };
  useEffect(load, []);
  if (!s) return <p className="empty">Loading…</p>;
  const max = Math.max(1, ...s.byCategory.map((c) => c.revenue));
  return (<><h2>Admin dashboard</h2>
    <div className="stats">{Object.entries(s.totals).map(([k, v]) => <div className="panel" key={k}><div className="label">{k}</div><div className="big">{v}</div></div>)}</div>
    <h3>Sales by category</h3>
    <div className="panel">{s.byCategory.map((c) => <div className="barrow" key={c._id}><span>{c._id}</span>
      <div className="bar"><i style={{ width: (c.revenue / max) * 100 + '%' }} /></div><b>{money(c.revenue)}</b><small>{c.sold} sold · avg {money(Math.round(c.avgPrice))}</small></div>)}
      {!s.byCategory.length && <p className="muted">No completed sales yet.</p>}</div>
    <h3>Most active bidders</h3>
    <table><tbody>{s.topBidders.map((b) => <tr key={b._id}><td>{b.name}</td><td>{b.bids} bids</td><td>Highest {money(b.highest)}</td></tr>)}</tbody></table>
    <h3>All auctions</h3>
    <table><tbody>{list.map((a) => <tr key={a._id}><td><Link to={'/auction/' + a._id}>{a.title}</Link></td><td>{a.seller?.name}</td><td>{a.status}</td>
      <td><button className="ghost" onClick={async () => { if (confirm('Delete auction and its bids?')) { await api('/auctions/' + a._id, { method: 'DELETE' }); load(); } }}>Delete</button></td></tr>)}</tbody></table></>);
}
