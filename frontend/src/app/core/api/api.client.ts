import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import type {
  ApiErrorBody,
  LeaderboardResponse,
  QuestionSetsResponse,
  SessionPayload,
  SessionResponse,
} from './api.models';

/** Thrown by {@link ApiClient}. `status` 0 = network error / offline. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

function toApiError(err: unknown): ApiError {
  if (err instanceof HttpErrorResponse) {
    const body = err.error as Partial<ApiErrorBody> | null;
    return new ApiError(err.status, body?.error?.code ?? 'network', body?.error?.message ?? err.message);
  }
  return new ApiError(0, 'network', String(err));
}

/** Thin typed wrapper around the Part 1 endpoints. Paths are relative; the interceptor adds the server URL and key. */
@Injectable({ providedIn: 'root' })
export class ApiClient {
  private readonly http = inject(HttpClient);

  private async call<T>(request: () => Promise<T>): Promise<T> {
    try {
      return await request();
    } catch (err) {
      throw toApiError(err);
    }
  }

  healthz(): Promise<{ status: string }> {
    return this.call(() => firstValueFrom(this.http.get<{ status: string }>('/healthz')));
  }

  getQuestionSets(from: string, days: number): Promise<QuestionSetsResponse> {
    return this.call(() =>
      firstValueFrom(
        this.http.get<QuestionSetsResponse>('/api/v1/question-sets', { params: { from, days } }),
      ),
    );
  }

  /** Resolves with the HTTP status (201 new, 200 already stored). */
  async postSession(payload: SessionPayload): Promise<{ status: number; body: SessionResponse }> {
    return this.call(async () => {
      const res = await firstValueFrom(
        this.http.post<SessionResponse>('/api/v1/sessions', payload, { observe: 'response' }),
      );
      return { status: res.status, body: res.body! };
    });
  }

  postContact(sessionId: string, email: string): Promise<void> {
    return this.call(async () => {
      await firstValueFrom(
        this.http.post<void>(`/api/v1/sessions/${encodeURIComponent(sessionId)}/contact`, { email }),
      );
    });
  }

  /** False when someone already played under this name that day (names compared by usernameKey). */
  usernameAvailable(name: string, date: string): Promise<boolean> {
    return this.call(async () => {
      const res = await firstValueFrom(
        this.http.get<{ available: boolean }>('/api/v1/usernames/available', { params: { name, date } }),
      );
      return res.available;
    });
  }

  getLeaderboard(date: string, limit: number): Promise<LeaderboardResponse> {
    return this.call(() =>
      firstValueFrom(
        this.http.get<LeaderboardResponse>('/api/v1/leaderboard', { params: { date, limit } }),
      ),
    );
  }
}
