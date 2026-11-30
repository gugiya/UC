import { Switch, Route, Router as WouterRouter } from "wouter";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import Dashboard from "@/pages/Dashboard";
import Capa from "@/pages/Capa";
import CapaCalculationSettings from "@/pages/CapaCalculationSettings";
import { UcGate } from "@/lib/UcAccess";
import TeamMembers from "@/pages/TeamMembers";
import NotFound from "@/pages/not-found";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
    },
  },
});

function Router() {
  return (
    <Switch>
      <Route path="/admin/team-members" component={TeamMembers} />
      <Route path="/" component={Dashboard} />
      <Route
        path="/capa/calculation-settings"
        component={CapaCalculationSettings}
      />
      <Route path="/capa" component={Capa} />
      <Route component={NotFound} />
    </Switch>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, "")}>
          <UcGate><Router /></UcGate>
        </WouterRouter>
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
