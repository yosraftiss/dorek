import { Suspense, lazy, useEffect, useState } from 'react';
import { Navigate, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom';
import { AssistListener, Btn, Loading, PatientShell, StaffShell, Title, Toasts } from './ui.jsx';
import { L, useLang } from './lib/lang.js';
import { homeOf, loadUser, useUser } from './lib/api.js';
import { load } from './lib/store.js';
import Home, { Welcome } from './pages/Home.jsx';
import Take, { ChooseHospital } from './pages/Take.jsx';
import Ticket, { MyTicket } from './pages/Ticket.jsx';
import Voice from './pages/Voice.jsx';
import Nour from './pages/Nour.jsx';
import { Appointments, MeHome, Medicines, MyFile, NeedLogin } from './pages/Me.jsx';
import { ChangePassword, Login, NewHospital, OwnerSetup } from './pages/Account.jsx';
import { Kiosk, Screen, SmsPhone, kioskAllowed } from './pages/Public.jsx';
const Doctor = lazy(() => import('./pages/Staff.jsx').then(m => ({ default: m.Doctor }))), Desk = lazy(() => import('./pages/Staff.jsx').then(m => ({ default: m.Desk }))), Admin = lazy(() => import('./pages/Admin.jsx')), Owner = lazy(() => import('./pages/Admin.jsx').then(m => ({ default: m.Owner }))), Stats = lazy(() => import('./pages/Stats.jsx'));

const P = ({ children }) => <PatientShell>{children}</PatientShell>;
/** Espace patient : demande la connexion si besoin. */
function Mine({ children }) { const u = useUser(); if (u === undefined) return <P><Loading /></P>; if (!u) return <P><NeedLogin /></P>; return u.role === 'patient' ? <P>{children}</P> : <Navigate to={homeOf(u)} replace />; }
/** Espace du personnel : chacun son rôle, et mot de passe provisoire à changer d'abord. */
function Team({ roles, children }) { const u = useUser(), nav = useNavigate(); if (u === undefined) return <StaffShell><Loading /></StaffShell>; if (!u) return <Navigate to="/login" replace />; if (!roles.includes(u.role)) return <Navigate to={homeOf(u)} replace />; return <StaffShell>{u.mustChange ? <ChangePassword onDone={() => nav(homeOf(u))} /> : <Suspense fallback={<Loading />}>{children}</Suspense>}</StaffShell>; }
function KioskGate() { const u = useUser(), { slug } = useParams(); if (u === undefined) return <P><Loading /></P>; return kioskAllowed(u, slug) ? <StaffShell><Kiosk /></StaffShell> : <Navigate to="/login" replace />; }
function ScreenPage() { const u = useUser(); const S = u && u.role !== 'patient' ? StaffShell : P; return <S><Screen /></S>; }
const Lost = () => <section className="wrap band st mid"><Title>{L('هذه الصفحة غير موجودة', 'Cette page n’existe pas', 'This page doesn’t exist')}</Title><Btn kind="p" to="/">{L('إلى البداية', 'Retour à l’accueil', 'Back to start')}</Btn></section>;

export default function App() {
  useLang(); const loc = useLocation(); useEffect(() => { loadUser(); }, []); useEffect(() => { scrollTo(0, 0); }, [loc.pathname]);
  const [hi, setHi] = useState(!load('welcomed')); if (hi && /^\/($|take)/.test(loc.pathname)) return <Welcome onDone={() => setHi(false)} />;
  return <><AssistListener /><Toasts /><Routes>
    <Route path="/" element={<P><Home /></P>} /><Route path="/take" element={<P><ChooseHospital /></P>} /><Route path="/take/:slug" element={<P><Take /></P>} /><Route path="/t/:token" element={<P><Ticket /></P>} /><Route path="/my-ticket" element={<P><MyTicket /></P>} /><Route path="/voice" element={<Voice />} /><Route path="/nour" element={<P><Nour /></P>} /><Route path="/sms" element={<P><SmsPhone /></P>} />
    <Route path="/me" element={<Mine><MeHome /></Mine>} /><Route path="/me/appointments" element={<Mine><Appointments /></Mine>} /><Route path="/me/medicines" element={<Mine><Medicines /></Mine>} /><Route path="/me/file" element={<Mine><MyFile /></Mine>} />
    <Route path="/login" element={<P><Login /></P>} /><Route path="/setup" element={<P><OwnerSetup /></P>} /><Route path="/hospitals/new" element={<P><NewHospital /></P>} /><Route path="/screen/:slug" element={<ScreenPage />} /><Route path="/kiosk/:slug" element={<KioskGate />} />
    <Route path="/doctor" element={<Team roles={['doctor']}><Doctor /></Team>} /><Route path="/desk" element={<Team roles={['reception', 'admin']}><Desk /></Team>} /><Route path="/admin" element={<Team roles={['admin']}><Admin /></Team>} /><Route path="/stats" element={<Team roles={['admin']}><Stats /></Team>} /><Route path="/owner" element={<Team roles={['owner']}><Owner /></Team>} />
    <Route path="*" element={<P><Lost /></P>} /></Routes></>;
}
