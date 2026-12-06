import { DatePipe } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { JoinQr } from '../../shared/join-qr/join-qr';
import { ApiClient } from '../../core/api/api.client';
import { DeviceSettings } from '../../core/config/device-settings';
import { PREFETCH_DAYS } from '../../core/config/game.config';
import { QuestionSetRepository } from '../../core/content/question-set.repository';
import { ConnectivityService } from '../../core/sync/connectivity.service';
import { OutboxService } from '../../core/sync/outbox.service';
import { SyncService } from '../../core/sync/sync.service';
import { CLOCK } from '../../game/engine/clock';

/** Hidden staff screen (plan §3.10). Opened by holding the Home title for 3 s. */
@Component({
  selector: 'app-setup-page',
  imports: [RouterLink, DatePipe, JoinQr],
  templateUrl: './setup.page.html',
  styleUrl: './setup.page.css',
})
export class SetupPage {
  protected readonly settings = inject(DeviceSettings);
  protected readonly content = inject(QuestionSetRepository);
  protected readonly outbox = inject(OutboxService);
  protected readonly connectivity = inject(ConnectivityService);
  private readonly sync = inject(SyncService);
  private readonly api = inject(ApiClient);
  private readonly clock = inject(CLOCK);

  protected readonly serverUrl = signal(this.settings.serverUrl());
  protected readonly joinUrl = signal(this.settings.joinUrl());
  protected readonly testResult = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected readonly saved = signal(false);

  protected value(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  protected async save(event: Event): Promise<void> {
    event.preventDefault();
    await this.settings.save(this.serverUrl(), this.joinUrl());
    this.saved.set(true);
    await this.syncNow();
  }

  /** /healthz, then GET /question-sets. */
  protected async testConnection(): Promise<void> {
    this.busy.set(true);
    this.testResult.set('Testing…');
    try {
      await this.api.healthz();
    } catch (err) {
      this.testResult.set(`✖ /healthz failed: ${(err as Error).message}`);
      this.busy.set(false);
      return;
    }
    try {
      const res = await this.api.getQuestionSets(this.clock.today(), PREFETCH_DAYS);
      this.testResult.set(`✔ Connected. ${res.sets.length} set(s) available: ${res.sets.map((s) => s.date).join(', ')}`);
    } catch (err) {
      this.testResult.set(`✖ /healthz ok, but question-sets failed: ${(err as Error).message}`);
    }
    this.busy.set(false);
  }

  protected async syncNow(): Promise<void> {
    this.busy.set(true);
    await this.sync.syncNow(true);
    this.busy.set(false);
  }

  protected async clearDeadLetters(): Promise<void> {
    if (!confirm(`Delete ${this.outbox.deadLetterCount()} rejected submission(s)? This cannot be undone.`)) return;
    await this.outbox.clearDeadLetters();
  }
}
