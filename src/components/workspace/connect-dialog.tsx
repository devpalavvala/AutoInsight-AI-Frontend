import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, Loader2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { fetchOpenApi, setAuthTokens } from "@/lib/api/client";
import { login } from "@/lib/api/auth";

export function ConnectDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const queryClient = useQueryClient();

  const save = async () => {
    setError(null);
    setTesting(true);
    try {
      const { accessToken, refreshToken } = await login(email.trim(), password);
      setAuthTokens(accessToken, refreshToken);
      await fetchOpenApi();
      await queryClient.invalidateQueries({ queryKey: ["openapi"] });
      await queryClient.invalidateQueries({ queryKey: ["datasets"] });
      onOpenChange(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Sign-in failed.");
    } finally {
      setTesting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Sign in to AutoInsight AI</DialogTitle>
          <DialogDescription>
            Use your account credentials. Requests are sent through the app's secure connection to
            your analytics backend.
          </DialogDescription>
        </DialogHeader>
        <div className="connection-form">
          <Label htmlFor="api-email">Email</Label>
          <Input
            id="api-email"
            type="email"
            autoComplete="email"
            placeholder="you@company.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <Label htmlFor="api-password">Password</Label>
          <Input
            id="api-password"
            type="password"
            autoComplete="current-password"
            placeholder="Your account password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          {error && (
            <p className="result-error">
              <AlertTriangle size={15} /> {error}
            </p>
          )}
          <button
            className="primary-button"
            onClick={save}
            disabled={testing || !email.trim() || !password}
          >
            {testing ? <Loader2 size={15} className="spin" /> : <CheckCircle2 size={15} />}
            {testing ? "Signing in…" : "Sign in"}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
