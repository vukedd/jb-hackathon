import type { Routes } from '@angular/router';
import { LeaderboardPage } from './features/leaderboard/leaderboard.page';
import { Home } from './features/home/home';
import { JoinPage } from './features/join/join.page';
import { PlayPage, requireUsername } from './features/play/play.page';
import { SetupPage } from './features/setup/setup.page';
import { Username } from './features/username/username';

/** Plan §3.3. The whole game runs inside /play; no route changes mid-game. */
export const routes: Routes = [
  { path: '', component: Home, title: 'JetBrillion' },
  { path: 'leaderboard', component: LeaderboardPage, title: 'JetBrillion · Leaderboard' },
  { path: 'username', component: Username, title: 'JetBrillion · Player' },
  { path: 'play', component: PlayPage, canActivate: [requireUsername], title: 'JetBrillion · Trip' },
  { path: 'setup', component: SetupPage, title: 'JetBrillion · Setup' },
  { path: 'join', component: JoinPage, title: 'JetBrillion · Scan to play' },
  { path: '**', redirectTo: '' },
];
