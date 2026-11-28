import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import type { CharacterSummary, PartyMember } from "@shared/schema";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { errMessage } from "@/lib/api";
import { Panel, Empty } from "@/components/Panel";
import { InitiativeTracker } from "@/components/Initiative";
import { imgProxy } from "@/components/Compendium";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { Users, RefreshCw, Link2, Plus, Trash2, Shield, Heart, Eye, Swords, ExternalLink, Loader2 } from "lucide-react";

const inv = () => queryClient.invalidateQueries({ queryKey: ["/api/party"] });

export function PartyList() {
  const { toast } = useToast();
  const { data: party = [] } = useQuery<PartyMember[]>({ queryKey: ["/api/party"] });
  const [link, setLink] = useState("");
  const [manual, setManual] = useState("");
  const fail = async (e: unknown) => toast({ title: "Something went wrong", description: await errMessage(e), variant: "destructive" });
  const imp = useMutation({ mutationFn: () => apiRequest("POST", "/api/party/import", { input: link }), onSuccess: () => { setLink(""); inv(); toast({ title: "Character imported" }); }, onError: fail });
  const refresh = useMutation({ mutationFn: () => apiRequest("POST", "/api/party/refresh"), onSuccess: () => { inv(); toast({ title: "Party refreshed from D&D Beyond" }); }, onError: fail });
  const add = useMutation({ mutationFn: () => apiRequest("POST", "/api/party", { name: manual }), onSuccess: () => { setManual(""); inv(); }, onError: fail });
  const del = useMutation({ mutationFn: (id: number) => apiRequest("DELETE", `/api/party/${id}`), onSuccess: inv });

  return (
    <Panel title="Party" icon={<Users className="h-4 w-4" />} testId="panel-party"
      actions={<Button size="sm" variant="secondary" onClick={() => refresh.mutate()} disabled={refresh.isPending || !party.some((p) => p.ddbId)} data-testid="button-refresh-party">{refresh.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}<span className="ml-1">Refresh</span></Button>}>
      <div className="flex flex-col gap-3">
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (link.trim()) imp.mutate(); }}>
          <Input value={link} onChange={(e) => setLink(e.target.value)} placeholder="D&D Beyond character link or ID" data-testid="input-import-character" />
          <Button type="submit" disabled={!link.trim() || imp.isPending} data-testid="button-import-character">{imp.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Link2 className="h-4 w-4" />}<span className="ml-1">Import</span></Button>
        </form>
        {party.length === 0 && <Empty icon={<Users className="h-6 w-6" />} title="No party yet" hint="Import characters by link, pick a linked campaign in Settings, or add someone manually." />}
        <ul className="grid gap-2 sm:grid-cols-2">
          {party.map((m) => {
            const d = JSON.parse(m.data) as CharacterSummary;
            return (
              <li key={m.id} className="flex gap-3 rounded-md border border-border bg-background/40 p-3" data-testid={`party-${m.id}`}>
                {d.avatarUrl ? <img src={imgProxy(d.avatarUrl)} alt="" className="h-12 w-12 shrink-0 rounded-md object-cover" /> : <div className="grid h-12 w-12 shrink-0 place-items-center rounded-md bg-muted font-display text-lg">{d.name.slice(0, 1)}</div>}
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-1 truncate text-sm font-semibold">{d.name}{d.url && <a href={d.url} target="_blank" rel="noopener noreferrer" className="text-muted-foreground hover:text-foreground" aria-label="Open on D&D Beyond"><ExternalLink className="h-3 w-3" /></a>}</p>
                  <p className="truncate text-xs text-muted-foreground">{[d.race, d.classes, d.level && `Lvl ${d.level}`].filter(Boolean).join(" · ") || "Manual entry"}</p>
                  <p className="mt-1 flex flex-wrap gap-x-3 font-mono text-xs">
                    {d.hpMax != null && <span className="flex items-center gap-0.5"><Heart className="h-3 w-3 text-destructive" />{d.hpCurrent}/{d.hpMax}</span>}
                    {d.ac != null && <span className="flex items-center gap-0.5"><Shield className="h-3 w-3" />{d.ac}</span>}
                    {d.passivePerception != null && <span className="flex items-center gap-0.5"><Eye className="h-3 w-3" />{d.passivePerception}</span>}
                    {d.initiativeBonus != null && <span className="flex items-center gap-0.5"><Swords className="h-3 w-3" />{d.initiativeBonus >= 0 ? "+" : ""}{d.initiativeBonus}</span>}
                  </p>
                </div>
                <Button size="icon" variant="ghost" className="h-8 w-8 shrink-0 text-muted-foreground" onClick={() => del.mutate(m.id)} aria-label={`Remove ${d.name}`} data-testid={`button-remove-party-${m.id}`}><Trash2 className="h-3.5 w-3.5" /></Button>
              </li>
            );
          })}
        </ul>
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (manual.trim()) add.mutate(); }}>
          <Input value={manual} onChange={(e) => setManual(e.target.value)} placeholder="Add a character by name" className="h-9" data-testid="input-manual-party" />
          <Button type="submit" size="sm" variant="secondary" disabled={!manual.trim()} data-testid="button-add-manual"><Plus className="h-4 w-4" /></Button>
        </form>
      </div>
    </Panel>
  );
}

export default function PartyPage() {
  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <PartyList />
      <Panel title="Initiative" icon={<Swords className="h-4 w-4" />} testId="panel-initiative"><InitiativeTracker /></Panel>
    </div>
  );
}
