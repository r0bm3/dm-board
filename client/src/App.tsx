import { Switch, Route, Router } from "wouter";
import { useHashLocation } from "wouter/use-hash-location";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/not-found";
import { StoreProvider } from "@/state/store";
import { Shell } from "@/components/Shell";
import { EntrySheetHost } from "@/components/Compendium";
import { AccessGate, type Access } from "@/components/AccessGate";
import { useQuery } from "@tanstack/react-query";
import { Dashboard, DicePage, TimersPage, SoundsPage, CompendiumPage } from "@/pages/Simple";
import MapsPage from "@/pages/Maps";
import PartyPage from "@/pages/Party";
import SettingsPage from "@/pages/Settings";
import PlayerView from "@/pages/PlayerView";
import { ThemeHost } from "@/lib/theme";

function DmApp() {
  return (
    <Shell>
      <Switch>
        <Route path="/" component={Dashboard} />
        <Route path="/sounds" component={SoundsPage} />
        <Route path="/dice" component={DicePage} />
        <Route path="/timers" component={TimersPage} />
        <Route path="/maps" component={MapsPage} />
        <Route path="/party" component={PartyPage} />
        <Route path="/compendium" component={CompendiumPage} />
        <Route path="/settings" component={SettingsPage} />
        <Route component={NotFound} />
      </Switch>
      <EntrySheetHost />
    </Shell>
  );
}

/** A device signed in with the player code gets the player page and nothing else. */
function Routes() {
  const { data: access } = useQuery<Access>({ queryKey: ["/api/access"], retry: false, staleTime: 0 });
  if (access?.role === "player") return <Router hook={useHashLocation}><PlayerView /></Router>;
  return (
    <StoreProvider>
      <Router hook={useHashLocation}>
        <Switch>
          <Route path="/player" component={PlayerView} />
          <Route path="/player/:who" component={PlayerView} />
          <Route component={DmApp} />
        </Switch>
      </Router>
    </StoreProvider>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <ThemeHost />
        <Toaster />
        <AccessGate>
          <Routes />
        </AccessGate>
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
