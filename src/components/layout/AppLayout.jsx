import { useEffect, useState } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { LogOut, Menu as MenuIcon, PanelLeftClose, PanelLeftOpen, RotateCcw, Search, X } from 'lucide-react';
import { ROLE_BY_ID, env } from '@/config';
import { IconButton } from '@/components/ui/Button';
import { Person } from '@/components/ui/Display';
import { Menu } from '@/components/ui/Menu';
import { ConfirmModal } from '@/components/ui/Modal';
import { useAuth } from '@/context/AuthContext';
import { useServiceAction } from '@/hooks/useService';
import { authService } from '@/services';
import { Brand } from './Brand';
import { NAVIGATION } from './navigation';
import { SearchDialog } from './SearchDialog';

export function AppLayout() {
  const { user, can, logout } = useAuth();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [isSearching, setIsSearching] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const reset = useServiceAction(authService.resetDemoData);

  /** Leave the current page first, so the next person to sign in does not land on it. */
  const leave = (endSession) => {
    navigate('/dashboard', { replace: true });
    return endSession();
  };
  const isActive = ({ to }) => pathname === to || pathname.startsWith(`${to}/`);

  useEffect(() => {
    setIsDrawerOpen(false);
    window.scrollTo(0, 0);
  }, [pathname]);

  useEffect(() => {
    const onKey = (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        if (!document.querySelector('dialog[open]')) setIsSearching(true);
      }
      if (event.key === 'Escape') setIsDrawerOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className={`shell ${isCollapsed ? 'is-collapsed' : ''} ${isDrawerOpen ? 'is-drawer-open' : ''}`}>
      <a className="skip-link" href="#main">Skip to content</a>
      <header className="mobile-bar">
        <IconButton icon={MenuIcon} label="Open menu" aria-expanded={isDrawerOpen} onClick={() => setIsDrawerOpen(true)} />
        <Brand />
        <IconButton icon={Search} label="Search" onClick={() => setIsSearching(true)} />
      </header>
      <div className="drawer-scrim" onClick={() => setIsDrawerOpen(false)} />
      <aside className="sidebar">
        <div className="sidebar-top">
          <Brand compact={isCollapsed && !isDrawerOpen} />
          <span className="drawer-close"><IconButton icon={X} label="Close menu" onClick={() => setIsDrawerOpen(false)} /></span>
        </div>
        <button type="button" className="search-trigger" onClick={() => setIsSearching(true)} aria-label="Search" title="Search">
          <Search size={16} aria-hidden /><span className="nav-label">Search</span><kbd className="nav-label">Ctrl K</kbd>
        </button>
        <nav aria-label="Main">
          {NAVIGATION.filter((item) => !item.permission || can(item.permission)).map((item) => (
            <Link key={item.to} to={item.to} className={`nav-link ${isActive(item) ? 'is-active' : ''}`} aria-current={isActive(item) ? 'page' : undefined}
              title={isCollapsed ? item.label : undefined} aria-label={item.label}>
              <item.icon size={18} strokeWidth={1.9} aria-hidden /><span className="nav-label">{item.label}</span>
            </Link>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <button type="button" className="nav-link collapse-button" onClick={() => setIsCollapsed((value) => !value)} aria-label={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'} title={isCollapsed ? 'Expand sidebar' : undefined}>
            {isCollapsed ? <PanelLeftOpen size={18} aria-hidden /> : <PanelLeftClose size={18} aria-hidden />}<span className="nav-label">Collapse</span>
          </button>
          <div className="account">
            <Menu label="Account" className="account-button" trigger={<Person user={user} detail={ROLE_BY_ID[user.roleId].label} />}
              items={[
                env.demoMode && { label: 'Reset demo data', icon: RotateCcw, onSelect: () => setIsResetting(true) },
                { label: 'Sign out', icon: LogOut, onSelect: () => leave(logout) },
              ]} />
            <IconButton icon={LogOut} label="Sign out" onClick={() => leave(logout)} />
          </div>
        </div>
      </aside>
      <main id="main" tabIndex={-1}><div className="page" key={pathname}><Outlet /></div></main>
      {isSearching && <SearchDialog onClose={() => setIsSearching(false)} />}
      {isResetting && (
        <ConfirmModal title="Reset demo data?" message="Every change made in this browser is replaced with the original sample data, and you are signed out."
          confirmLabel="Reset data" isLoading={reset.isPending} onClose={() => setIsResetting(false)} onConfirm={() => leave(reset.run)} />
      )}
    </div>
  );
}
