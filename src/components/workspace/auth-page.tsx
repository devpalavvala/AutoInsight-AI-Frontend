import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { ArrowRight, BrainCircuit, Loader2, LockKeyhole, Sparkles } from "lucide-react";
import { Input } from "@/components/ui/input";
import { setAuthTokens } from "@/lib/api/client";
import { login, register } from "@/lib/api/auth";
import { useSignedIn } from "./auth-button";

export function AuthPage({ register: isRegister = false }: { register?: boolean }) {
  const navigate = useNavigate();
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const signedIn = useSignedIn();

  // Already signed in — skip the login form entirely.
  useEffect(() => {
    if (signedIn) void navigate({ to: "/" });
  }, [signedIn, navigate]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      if (isRegister) {
        const { token, refreshToken, needsVerification } = await register(
          displayName.trim(),
          email.trim(),
          password,
        );
        if (token) {
          setAuthTokens(token, refreshToken);
          navigate({ to: "/" });
        } else {
          setNotice("Account created. Check your email for a verification link, then sign in.");
        }
      } else {
        const { accessToken, refreshToken } = await login(email.trim(), password);
        setAuthTokens(accessToken, refreshToken);
        navigate({ to: "/" });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-story">
        <Link to="/" className="auth-brand">
          AutoInsight <span>AI</span>
        </Link>
        <div>
          <span className="banner-label">
            <Sparkles size={15} /> INTELLIGENCE STARTS HERE
          </span>
          <h1>
            Your data.
            <br />A world of possibility.
          </h1>
          <p>One workspace to explore, understand and unlock the intelligence in your data.</p>
          <div className="auth-orbit">
            <BrainCircuit size={80} />
          </div>
        </div>
        <span>Designed for discovery.</span>
      </div>
      <div className="auth-form">
        <Link to={signedIn ? "/" : "/datasets"} className="text-link">
          ← Back to workspace
        </Link>
        <span className="empty-icon">
          <LockKeyhole size={28} />
        </span>
        <h2>{isRegister ? "Start your next discovery" : "Welcome back"}</h2>
        <p>
          {isRegister
            ? "Create your AutoInsight AI account."
            : "Sign in to your analytics workspace."}
        </p>
        <form onSubmit={submit}>
          {isRegister && (
            <>
              <label htmlFor="display-name">Display name</label>
              <Input
                id="display-name"
                autoComplete="name"
                placeholder="Your name"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                required
                minLength={2}
              />
            </>
          )}
          <label htmlFor="email">Email address</label>
          <Input
            id="email"
            type="email"
            autoComplete="email"
            placeholder="you@company.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
          <label htmlFor="password">Password</label>
          <Input
            id="password"
            type="password"
            autoComplete={isRegister ? "new-password" : "current-password"}
            placeholder={isRegister ? "At least 12 characters" : "Enter your password"}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            minLength={isRegister ? 12 : 1}
          />
          {error && <p className="result-error auth-message">{error}</p>}
          {notice && <p className="auth-notice auth-message">{notice}</p>}
          <button className="primary-button" disabled={busy}>
            {busy ? <Loader2 size={16} className="spin" /> : null}
            {isRegister ? "Create account" : "Sign in"}
            <ArrowRight size={16} />
          </button>
        </form>
        <p className="auth-switch">
          {isRegister ? "Already have an account?" : "New to AutoInsight?"}{" "}
          <Link to={isRegister ? "/login" : "/register"}>
            {isRegister ? "Sign in" : "Create an account"}
          </Link>
        </p>
      </div>
    </div>
  );
}
