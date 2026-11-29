import { useState, type ReactNode } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { KeyRound, Loader2, ShieldAlert } from "lucide-react";

export interface Access { required: boolean; authorized: boolean; role: "dm" | "player" | null; local: boolean; secure: boolean; https: boolean }

/** The same page over HTTPS. The server answers both on one port. */
export const httpsUrl = () => `https://${window.location.host}${window.location.pathname}${window.location.hash}`;

/**
 * When DM Board runs on another machine it asks each new device for an access code once.
 * On the machine it runs on, and in the hosted preview, this renders the app straight away.
 */
export function AccessGate({ children }: { children: ReactNode }) {
  const { data, isLoading } = useQuery<Access>({ queryKey: ["/api/access"], retry: false, staleTime: 0 });
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const login = useMutation({
    mutationFn: () => apiRequest("POST", "/api/access/login", { code }),
    onSuccess: () => { setError(""); queryClient.invalidateQueries(); },
    onError: (e: any) => {
      const m = String(e?.message ?? "");
      setError(m.startsWith("429") ? "Too many wrong codes. Wait ten minutes and try again." : m.startsWith("401") ? "That code is not right." : "Could not reach DM Board. Check the address and try again.");
    },
  });

  if (isLoading) return <div className="grid min-h-screen place-items-center bg-background text-muted-foreground"><Loader2 className="h-5 w-5 animate-spin" /></div>;
  if (!data || !data.required || data.authorized) return <>{children}</>;

  const insecure = !window.isSecureContext;
  return (
    <div className="grid min-h-screen place-items-center bg-background p-4" data-testid="screen-access">
      <form className="w-full max-w-sm rounded-lg border border-card-border bg-card p-6" onSubmit={(e) => { e.preventDefault(); if (code.trim()) login.mutate(); }}>
        <div className="mb-4 flex items-center gap-2 text-primary"><KeyRound className="h-5 w-5" /><h1 className="text-base font-semibold text-foreground">DM Board</h1></div>
        <p className="mb-1 text-sm">Enter your code to join the table.</p>
        <p className="mb-4 text-xs text-muted-foreground">Players get theirs from the DM. The DM finds both codes on the computer DM Board runs on, under Settings, Other devices. You only need it once on this device.</p>
        <Input value={code} onChange={(e) => setCode(e.target.value)} placeholder="XXXX-XXXX" autoFocus autoCapitalize="characters" autoComplete="off" spellCheck={false}
          className="mb-3 h-11 text-center font-mono text-lg tracking-widest" aria-label="Access code" data-testid="input-access-code" />
        <Button type="submit" className="w-full" disabled={!code.trim() || login.isPending} data-testid="button-access-submit">
          {login.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Join
        </Button>
        {error && <p className="mt-3 text-sm text-destructive" data-testid="text-access-error">{error}</p>}
        {insecure && data.https && (
          <p className="mt-4 flex gap-2 text-xs text-muted-foreground"><ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
            <span>This page was opened over plain HTTP. <a className="text-primary underline" href={httpsUrl()} data-testid="link-https">Switch to HTTPS</a> to be able to choose a sound output on this device.</span></p>
        )}
      </form>
    </div>
  );
}
