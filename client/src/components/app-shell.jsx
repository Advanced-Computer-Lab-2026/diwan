import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, LogOut, PanelLeftClose, PanelLeftOpen, SlidersHorizontal } from 'lucide-react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/auth-context.jsx';
import { useDemo } from '../context/demo-context.jsx';
import { getNavigation } from '../config/navigation.js';
import { ROLE_LABELS } from '../services/access.js';
import { Brand } from './brand.jsx';

export default function AppShell() {
  const { user, logout } = useAuth();
  const { scenario, setScenario } = useDemo();
  const [collapsed, setCollapsed] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const main = useRef(null);
  const navigation = getNavigation(user);
  const activeItem = navigation.find((item) => item.to === location.pathname);
  const pageTitle = activeItem?.title || (location.pathname.endsWith('/transcript') ? 'Transcript' : location.pathname.startsWith('/academic-history/') ? 'Academic history' : 'Workspace');

  useEffect(() => {
    document.title = `${pageTitle} | Diwan`;
    main.current?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [location.pathname, pageTitle]);

  return (
    <div className={`app-shell${collapsed ? ' is-collapsed' : ''}`}>
      <a className="skip-link" href="#main-content">Skip to content</a>
      <aside className="sidebar" aria-label="Workspace sidebar">
        <Link className="brand-link" to="/" aria-label="Diwan overview"><Brand compact={collapsed} /></Link>
        <div className="sidebar-term"><span className="term-dot" />{!collapsed && <>Academic term<span>Winter 2026</span></>}</div>
        <nav className="primary-navigation" aria-label="Main navigation">
          {navigation.map((item, index) => {
            const Icon = item.icon;
            return (
              <div key={item.to}>
                {navigation[index - 1]?.section !== item.section && !collapsed && <p className="nav-section">{item.section}</p>}
                <NavLink end={item.to === '/'} className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`} to={item.to} title={collapsed ? item.title : undefined} aria-label={item.title}>
                  <Icon size={18} aria-hidden="true" />
                  {!collapsed && <><span>{item.title}</span>{item.planned && <span className="nav-planned" aria-label="Planned">Soon</span>}</>}
                </NavLink>
              </div>
            );
          })}
        </nav>
        <div className="sidebar-bottom">
          {!collapsed && <div className="sidebar-note"><span className="eyebrow">A foundation to build on</span><p>Your academic year,<br />a little more organized.</p></div>}
          <button type="button" className="sidebar-toggle" onClick={() => setCollapsed(!collapsed)} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} aria-expanded={!collapsed}>
            {collapsed ? <ChevronRight size={18} aria-hidden="true" /> : <><ChevronLeft size={18} aria-hidden="true" />Collapse sidebar</>}
          </button>
        </div>
      </aside>
      <div className="workspace">
        <header className="topbar">
          <div className="topbar-location">
            <button className="icon-button compact-sidebar-toggle" type="button" aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} onClick={() => setCollapsed(!collapsed)}>
              {collapsed ? <PanelLeftOpen size={19} /> : <PanelLeftClose size={19} />}
            </button>
            <span>Workspace</span><span className="topbar-slash">/</span><strong>{pageTitle}</strong>
          </div>
          <div className="topbar-account">
            <span className="user-avatar" aria-hidden="true">{user.fullName[0]}</span>
            <div><strong>{user.fullName.split(' ')[0]}</strong><span>{ROLE_LABELS[user.role]}</span></div>
            <button className="icon-button" type="button" aria-label="Log out" title="Log out" onClick={() => { logout(); navigate('/login', { replace: true, state: null }); }}><LogOut size={18} aria-hidden="true" /></button>
          </div>
        </header>
        <div className="demo-toolbar">
          <div className="demo-toolbar-label"><SlidersHorizontal size={16} aria-hidden="true" /><strong>Workspace tools</strong></div>
          <div className="demo-scenario"><label htmlFor="demo-scenario">Data scenario</label><select id="demo-scenario" value={scenario} onChange={(event) => setScenario(event.target.value)}><option value="normal">Normal data</option><option value="loading">Loading</option><option value="empty">Empty data</option><option value="error">Request error</option></select></div>
        </div>
        <main id="main-content" className="main-content" ref={main} tabIndex={-1}><Outlet /></main>
        <footer className="workspace-footer"><span>Diwan / Academic workspace</span><span>Winter 2026</span></footer>
      </div>
    </div>
  );
}
