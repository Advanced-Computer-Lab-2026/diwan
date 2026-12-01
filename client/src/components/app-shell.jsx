import { useEffect, useRef, useState } from 'react';
import { Bell, LogOut, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../context/auth-context.jsx';
import { getNavigation } from '../config/navigation.js';
import { ROLE_LABELS } from '../services/access.js';
import { Brand } from './brand.jsx';
import { PageHeadingContext } from '../context/page-heading-context.jsx';
import { pageTrail } from '../utils/page-trail.js';
import { ThemeToggle } from './theme-toggle.jsx';
import { useUnreadNotifications } from '../hooks/use-unread-notifications.js';
import '../styles/app-shell.css';

const HEADER_TITLES = {
  '/profile': 'My profile',
  '/notifications': 'Notifications',
  '/slot-change-requests': 'Slot-change requests',
  '/my-extra-hours-requests': 'Extra-hours requests',
  '/my-exit-exam-requests': 'Exit-exam requests',
};

export default function AppShell() {
  const { user, logout } = useAuth();
  const location = useLocation();
  const hasUnread = useUnreadNotifications(user);
  // The sidebar stays collapsed on every page unless the toggle pins it open
  const [collapsed, setCollapsed] = useState(true);
  // Collapsed sidebar opens while the mouse (or keyboard focus) is on it, and closes when it leaves
  const [peeking, setPeeking] = useState(false);
  const compact = collapsed && !peeking;
  const main = useRef(null);
  // Pointing at the collapsed sidebar opens it after a short pause, so passing over it does not
  const peekTimer = useRef(null);
  const [heading, setHeading] = useState(null);
  function startPeek() { clearTimeout(peekTimer.current); peekTimer.current = setTimeout(() => setPeeking(true), 150); }
  function stopPeek() { clearTimeout(peekTimer.current); setPeeking(false); }
  useEffect(() => () => clearTimeout(peekTimer.current), []);
  const navigation = getNavigation(user);
  const activeItem = navigation.find((item) => item.to === location.pathname);
  const pageTitle = activeItem?.title || HEADER_TITLES[location.pathname] || (location.pathname.endsWith('/transcript') ? 'Transcript' : location.pathname.startsWith('/academic-history/') ? 'Academic history' : location.pathname.startsWith('/course-offerings/') ? 'Course offerings' : 'Workspace');
  // The breadcrumb follows the page's back link up to the overview
  const currentTitle = heading?.title || pageTitle;
  const crumbs = heading ? pageTrail(heading.backTo, heading.backLabel, user) : [];
  useEffect(() => {
    document.title = `${pageTitle} | Diwan`;
    main.current?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
    clearTimeout(peekTimer.current); setPeeking(false); // picking a page closes the sidebar that was opened by pointing at it
  }, [location.pathname, pageTitle]);

  return (
    <div className={`app-shell${collapsed ? ' is-collapsed' : ''}${collapsed && peeking ? ' is-peeking' : ''}`}>
      <a className="skip-link" href="#main-content">Skip to content</a>
      <aside
        className="sidebar"
        id="workspace-sidebar"
        aria-label="Workspace sidebar"
        onMouseEnter={startPeek}
        onMouseLeave={stopPeek}
        onFocus={() => { clearTimeout(peekTimer.current); setPeeking(true); }}
        onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) stopPeek(); }}
      >
        <Link className="brand-link" to="/" aria-label="Diwan overview"><Brand compact={compact} /></Link>
        <nav className="primary-navigation" aria-label="Main navigation">
          {navigation.map((item, index) => {
            const Icon = item.icon;
            return (
              <div key={item.to}>
                {navigation[index - 1]?.section !== item.section && !compact && <p className="nav-section">{item.section}</p>}
                <NavLink end={item.to === '/'} className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`} to={item.to} title={compact ? item.title : undefined} aria-label={item.title}>
                  <Icon size={18} aria-hidden="true" />
                  {!compact && <><span>{item.title}</span>{item.planned && <span className="nav-planned" aria-label="Planned">Soon</span>}</>}
                </NavLink>
              </div>
            );
          })}
        </nav>
      </aside>
      <div className="workspace">
        <header className="topbar">
          <div className="topbar-location">
            <button className="icon-button app-shell-toggle" type="button" aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} aria-expanded={!collapsed} aria-controls="workspace-sidebar" onClick={() => setCollapsed(!collapsed)}>
              {collapsed ? <PanelLeftOpen size={18} aria-hidden="true" /> : <PanelLeftClose size={18} aria-hidden="true" />}
            </button>
            <nav className="app-shell-breadcrumb" aria-label="Breadcrumb">
              <ol>
                {crumbs.map((crumb) => <li key={crumb.to}><Link to={crumb.to}>{crumb.label}</Link><span className="topbar-slash" aria-hidden="true">/</span></li>)}
                <li><strong aria-current="page">{currentTitle}</strong></li>
              </ol>
            </nav>
          </div>
          <div className="topbar-account">
            <ThemeToggle />
            <NavLink className="icon-button app-shell-notifications" to="/notifications" aria-label="Notifications" aria-describedby={hasUnread ? 'workspace-unread' : undefined} title={hasUnread ? 'Notifications (unread)' : 'Notifications'}>
              <Bell size={18} aria-hidden="true" />
              {hasUnread && <><span className="app-shell-unread-dot" aria-hidden="true" /><span className="sr-only" id="workspace-unread">You have unread notifications</span></>}
            </NavLink>
            <NavLink className="app-shell-profile" to="/profile" aria-label="My profile" aria-describedby="workspace-role" title="My profile">
              <span className="user-avatar" aria-hidden="true">{user.fullName[0]}</span>
              <span><strong>{user.fullName.split(' ')[0]}</strong><span className="app-shell-role" id="workspace-role">{ROLE_LABELS[user.role]}</span></span>
            </NavLink>
            <button className="icon-button" type="button" aria-label="Log out" title="Log out" onClick={logout}><LogOut size={18} aria-hidden="true" /></button>
          </div>
        </header>
        <main id="main-content" className="main-content" ref={main} tabIndex={-1}><PageHeadingContext.Provider value={setHeading}><Outlet /></PageHeadingContext.Provider></main>
        <footer className="workspace-footer"><span>Diwan / Academic workspace</span><span>Africa/Cairo</span></footer>
      </div>
    </div>
  );
}
