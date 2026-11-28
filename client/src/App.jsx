import { Routes, Route, Link, Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from './AuthContext';
import { Home, AuthForm, Detail, AuctionForm, MyAuctions, Admin } from './pages';

function Guard({ roles, children }) {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" />;
  return roles.includes(user.role) ? children : <Navigate to="/" />;
}

export default function App() {
  const { user, logout } = useAuth();
  const nav = useNavigate();
  return (<>
    <header className="bar">
      <Link to="/" className="logo">Bid<span>Zone</span></Link>
      <nav>
        <Link to="/">Auctions</Link>
        {user?.role === 'seller' && <><Link to="/my">My listings</Link><Link to="/sell">List an item</Link></>}
        {user?.role === 'admin' && <Link to="/admin">Admin</Link>}
        {user ? <button className="ghost" onClick={() => { logout(); nav('/'); }}>Log out ({user.name})</button>
          : <><Link to="/login">Log in</Link><Link to="/register" className="btn sm">Sign up</Link></>}
      </nav>
    </header>
    <main>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/login" element={<AuthForm mode="login" />} />
        <Route path="/register" element={<AuthForm mode="register" />} />
        <Route path="/auction/:id" element={<Detail />} />
        <Route path="/sell" element={<Guard roles={['seller']}><AuctionForm /></Guard>} />
        <Route path="/edit/:id" element={<Guard roles={['seller', 'admin']}><AuctionForm /></Guard>} />
        <Route path="/my" element={<Guard roles={['seller']}><MyAuctions /></Guard>} />
        <Route path="/admin" element={<Guard roles={['admin']}><Admin /></Guard>} />
        <Route path="*" element={<p className="empty">Page not found.</p>} />
      </Routes>
    </main>
  </>);
}
