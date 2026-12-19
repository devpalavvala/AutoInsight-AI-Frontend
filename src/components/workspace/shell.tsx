import { Link, useLocation } from "@tanstack/react-router";
import { useEffect, useState, type ReactNode } from "react";
import {
  Activity,
  ArrowUpRight,
  Bell,
  ChevronDown,
  ChevronsUpDown,
  HelpCircle,
  Menu,
  Moon,
  PanelLeftClose,
  Search,
  Sparkles,
  Sun,
  X,
} from "lucide-react";
import { navigation } from "./navigation";
import { useCurrentUser, userLabel } from "@/lib/api/auth";
import { getApiConfig } from "@/lib/api/client";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
export function Brand() {
  return (
    <span className="brand">
      <span className="brand-symbol">
        <Activity size={22} strokeWidth={2.6} />
      </span>
      <span>
        AutoInsight<span className="brand-ai"> AI</span>
      </span>
    </span>
  );
}
export function WorkspaceShell({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const [collapsed, setCollapsed] = useState(false);
  const [mobile, setMobile] = useState(false);
  const [dark, setDark] = useState(false);
  const [search, setSearch] = useState(false);
  const [query, setQuery] = useState("");
  const [notifications, setNotifications] = useState(false);
  const [help, setHelp] = useState(false);
  const [ready, setReady] = useState(false);
  const meQuery = useCurrentUser();
  const user = userLabel(meQuery.data);
  const signedIn = !!getApiConfig().token;
  const displayName = user?.name ?? "Workspace visitor";
  const avatarLetter = (displayName[0] ?? "W").toUpperCase();
  useEffect(() => {
    setReady(true);
  }, []);
  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
  }, [dark]);
  if (pathname === "/login" || pathname === "/register") return <>{children}</>;
  const current = navigation.find((item) => item.path === pathname)?.label ?? "Workspace";
  return (
    <div className={`workspace ${collapsed ? "sidebar-collapsed" : ""}`}>
      {mobile && (
        <button
          className="mobile-scrim"
          aria-label="Close navigation"
          onClick={() => setMobile(false)}
        />
      )}
      <aside className={`sidebar ${mobile ? "is-open" : ""}`}>
        <Link to="/" className="brand-link" aria-label="AutoInsight AI home">
          <Brand />
        </Link>
        <button className="workspace-picker" onClick={() => setHelp(true)}>
          <span className="workspace-avatar">A</span>
          <span className="nav-label">
            <strong>Personal workspace</strong>
            <small>Your analytics workspace</small>
          </span>
          <ChevronsUpDown size={14} className="nav-label" />
        </button>
        <nav aria-label="Main navigation">
          {["WORKSPACE", "INTELLIGENCE", "MANAGE"].map((group) => (
            <div className="nav-group" key={group}>
              <p className="nav-section nav-label">{group}</p>
              {navigation
                .filter((item) => item.group === group)
                .map((item) => (
                  <Link
                    key={item.path}
                    to={item.path}
                    onClick={() => setMobile(false)}
                    className={`nav-item ${pathname === item.path ? "active" : ""}`}
                    title={item.label}
                  >
                    <item.icon size={18} />
                    <span className="nav-label">{item.label}</span>
                    {item.path === "/assistant" && <span className="tiny-badge nav-label">AI</span>}
                  </Link>
                ))}
            </div>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="sidebar-note nav-label">
            <span className="note-icon">
              <Sparkles size={17} />
            </span>
            <strong>Your data. More possibilities.</strong>
            <p>Turn complex data into your next big idea.</p>
            <Link to="/assistant">
              Explore AI assistant <ArrowUpRight size={14} />
            </Link>
          </div>
          <button className="nav-item" onClick={() => setHelp(true)}>
            <HelpCircle size={18} />
            <span className="nav-label">Help & documentation</span>
            <ArrowUpRight size={14} className="nav-label ml-auto" />
          </button>
          <div className="sidebar-user">
            <span className="user-avatar">{avatarLetter}</span>
            <span className="nav-label">
              <strong>{displayName}</strong>
              <small>{user?.email ?? (signedIn ? "Signed in" : "Preview access")}</small>
            </span>
            <Link
              to={signedIn ? "/settings" : "/login"}
              className="nav-label"
              aria-label={signedIn ? "Account settings" : "Sign in to your account"}
            >
              <ChevronsUpDown size={16} />
            </Link>
          </div>
        </div>
      </aside>
      <div className="workspace-body">
        <header className="topbar">
          <div className="topbar-breadcrumb">
            <button
              className="icon-button desktop-toggle"
              aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              onClick={() => setCollapsed(!collapsed)}
            >
              <PanelLeftClose size={18} />
            </button>
            <button
              className="icon-button mobile-toggle"
              aria-label="Open navigation"
              onClick={() => setMobile(true)}
            >
              <Menu size={19} />
            </button>
            <span className="breadcrumb-divider" />
            <span className="muted-text">Workspace</span>
            <span className="breadcrumb-slash">/</span>
            <span>{current}</span>
          </div>
          <div className="topbar-actions">
            <button className="search-trigger" onClick={() => setSearch(true)}>
              <Search size={16} />
              <span>Search anything...</span>
              <kbd>⌘ K</kbd>
            </button>
            {ready && (
              <button
                className="icon-button"
                aria-label={dark ? "Switch to light theme" : "Switch to dark theme"}
                onClick={() => setDark(!dark)}
              >
                {dark ? <Sun size={18} /> : <Moon size={18} />}
              </button>
            )}
            <button
              className="icon-button notification-button"
              aria-label="Notifications"
              onClick={() => setNotifications(true)}
            >
              <Bell size={18} />
            </button>
            <span className="topbar-divider" />
            <Link
              to={signedIn ? "/settings" : "/login"}
              className="user-avatar small"
              aria-label={signedIn ? "Account settings" : "Sign in"}
            >
              {avatarLetter}
            </Link>
          </div>
        </header>
        <main className="main-content">{children}</main>
        <footer className="workspace-footer">
          <span>© 2026 AutoInsight AI</span>
          <span>
            <span className={`status-dot ${signedIn ? "" : "neutral"}`} />{" "}
            {signedIn ? "Signed in" : "Not signed in"} <span className="footer-divider">|</span>{" "}
            Designed for discovery
          </span>
        </footer>
      </div>
      <Dialog open={search} onOpenChange={setSearch}>
        <DialogContent>
          <DialogTitle>Find your next insight</DialogTitle>
          <DialogDescription>Search workspace tools and pages.</DialogDescription>
          <Input
            autoFocus
            placeholder="Search pages..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <div className="search-results">
            {navigation
              .filter((item) => item.label.toLowerCase().includes(query.toLowerCase()))
              .map((item) => (
                <Link to={item.path} key={item.path} onClick={() => setSearch(false)}>
                  <item.icon size={18} />
                  {item.label}
                  <ArrowUpRight size={15} />
                </Link>
              ))}
            {!navigation.some((item) => item.label.toLowerCase().includes(query.toLowerCase())) && (
              <p>No pages match your search.</p>
            )}
          </div>
        </DialogContent>
      </Dialog>
      <Dialog open={notifications} onOpenChange={setNotifications}>
        <DialogContent>
          <DialogTitle>Notifications</DialogTitle>
          <DialogDescription>Updates from your analytics workspace.</DialogDescription>
          <div className="modal-empty">
            <Bell size={32} />
            <h3>You’re all caught up</h3>
            <p>Live notifications will appear when your backend is connected.</p>
          </div>
        </DialogContent>
      </Dialog>
      <Dialog open={help} onOpenChange={setHelp}>
        <DialogContent>
          <DialogTitle>Welcome to AutoInsight AI</DialogTitle>
          <DialogDescription>
            Your workspace for data exploration and machine learning.
          </DialogDescription>
          <div className="help-steps">
            <p>
              <strong>01 · Sign in</strong>
              <br />
              Use your account to enable secure access and live data.
            </p>
            <p>
              <strong>02 · Bring your data</strong>
              <br />
              Select a CSV, XLSX or JSON dataset to get started.
            </p>
            <p>
              <strong>03 · Discover what’s next</strong>
              <br />
              Explore analysis, patterns, models and forecasts.
            </p>
          </div>
          <Link to="/settings" className="primary-button" onClick={() => setHelp(false)}>
            Open settings <ArrowUpRight size={16} />
          </Link>
        </DialogContent>
      </Dialog>
    </div>
  );
}
