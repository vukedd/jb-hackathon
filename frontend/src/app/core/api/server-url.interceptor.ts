import type { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { DeviceSettings } from '../config/device-settings';

/** Prefixes the configured server URL to every /api/v1 and /healthz request (plan §1.1). */
export const serverUrlInterceptor: HttpInterceptorFn = (req, next) => {
  const isApi = req.url.startsWith('/api/v1/');
  const isHealth = req.url === '/healthz';
  if (!isApi && !isHealth) return next(req);

  const settings = inject(DeviceSettings);
  return next(req.clone({ url: settings.serverUrl() + req.url }));
};
