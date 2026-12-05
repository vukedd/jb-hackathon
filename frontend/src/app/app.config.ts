import { provideHttpClient, withInterceptors } from '@angular/common/http';
import {
  type ApplicationConfig,
  inject,
  isDevMode,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import { provideRouter } from '@angular/router';
import { provideServiceWorker } from '@angular/service-worker';
import { routes } from './app.routes';
import { deviceKeyInterceptor } from './core/api/device-key.interceptor';
import { mockBackendInterceptor } from './core/api/mock-backend.interceptor';
import { SyncService } from './core/sync/sync.service';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes),
    // Order matters: the device-key interceptor adds the server URL first, then the
    // dev-only mock answers same-origin requests (a pass-through in production builds).
    provideHttpClient(withInterceptors([deviceKeyInterceptor, mockBackendInterceptor])),
    provideAppInitializer(async () => {
      const sync = inject(SyncService);
      try {
        await sync.init();
      } catch (err) {
        // Never block the first screen on storage problems; the sync below can still fill the cache.
        console.error('Startup load failed', err);
      }
      sync.start();
    }),
    provideServiceWorker('ngsw-worker.js', {
      enabled: !isDevMode(),
      registrationStrategy: 'registerWhenStable:30000',
    }),
  ],
};
