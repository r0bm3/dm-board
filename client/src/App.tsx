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
import { AccessGate } from "@/components/AccessGate";
import { Dashboard, DicePage, TimersPage, SoundsPage, CompendiumPage } from "@/pages/Simple";
import MapsPage from "@/pages/Maps";
import PartyPage from "@/pages/Party";
import SettingsPage from "@/pages/Settings";
import PlayerView from "@/pages/PlayerView";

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

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <Toaster />
        <AccessGate>
          <StoreProvider>
            <Router hook={useHashLocation}>
              <Switch>
                <Route path="/player" component={PlayerView} />
                <Route component={DmApp} />
              </Switch>
            </Router>
          </StoreProvider>
        </AccessGate>
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
