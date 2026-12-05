import type { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { DeviceSettings } from '../config/device-settings';

/** Prefixes the configured server URL and adds X-Device-Key to every /api/v1 request (plan §1.1). */
export const deviceKeyInterceptor: HttpInterceptorFn = (req, next) => {
  const isApi = req.url.startsWith('/api/v1/');
  const isHealth = req.url === '/healthz';
  if (!isApi && !isHealth) return next(req);

  const settings = inject(DeviceSettings);
  const url = settings.serverUrl() + req.url;
  const key = settings.deviceKey();

  return next(
    req.clone({
      url,
      setHeaders: isApi && key ? { 'X-Device-Key': key } : {},
    }),
  );
};
