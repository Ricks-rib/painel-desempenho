import { Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from '@/components/layout/AppShell';
import { OverviewPage } from '@/pages/OverviewPage';
import { MatchesPage } from '@/pages/MatchesPage';
import { PlayersPage } from '@/pages/PlayersPage';
import { PlayerDetailPage } from '@/pages/PlayerDetailPage';
import { WeaponsPage } from '@/pages/WeaponsPage';
import { ReportsPage } from '@/pages/ReportsPage';
import { SettingsPage } from '@/pages/SettingsPage';
import { RecommendationsPage } from '@/pages/RecommendationsPage';
import { AssistantPage } from '@/pages/AssistantPage';

export function App() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={<OverviewPage />} />
        <Route path="partidas" element={<MatchesPage />} />
        <Route path="jogadores" element={<PlayersPage />} />
        <Route path="jogadores/:playerId" element={<PlayerDetailPage />} />
        <Route path="armas" element={<WeaponsPage />} />
        <Route path="relatorios" element={<ReportsPage />} />

        <Route path="recomendacoes" element={<RecommendationsPage />} />

        <Route path="assistente" element={<AssistantPage />} />
        <Route path="configuracoes" element={<SettingsPage />} />

        {/* Rota desconhecida volta para a Visao Geral em vez de tela branca. */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
