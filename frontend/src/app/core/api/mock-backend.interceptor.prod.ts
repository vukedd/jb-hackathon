import type { HttpInterceptorFn } from '@angular/common/http';

/** Production replacement for mock-backend.interceptor.ts (see angular.json fileReplacements). */
export const mockBackendInterceptor: HttpInterceptorFn = (req, next) => next(req);

export function resetMockServer(): void {
  // No mock server in production builds.
}
