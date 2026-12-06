import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { QUESTIONS_PER_SESSION } from '../../core/config/game.config';
import { JoinQr } from '../../shared/join-qr/join-qr';
import { Kodee } from '../../shared/kodee/kodee';

/**
 * /join: a big "scan to play" screen for a TV or second screen at the booth. Readable from a
 * few metres away; players scan and play on their own phones.
 */
@Component({
  selector: 'app-join-page',
  imports: [JoinQr, Kodee, RouterLink],
  template: `
    <main class="join">
      <section class="qr-side">
        <app-join-qr />
      </section>
      <section class="text-side">
        <p class="eyebrow">// scan · play · travel</p>
        <h1 class="title">JETBRILLION</h1>
        <p class="pitch">
          Scan with your phone camera and play right away.<br />
          <strong>{{ questionCount }} questions · ~2 minutes</strong> · no app, no sign-up.
        </p>
        <p class="rule">The rarer your answer, the further Kodee flies: from Belgrade to Boston.</p>
        <div class="kodee"><app-kodee state="celebrating" /></div>
        <a class="back" routerLink="/">← Home</a>
      </section>
    </main>
  `,
  styles: `
    :host {
      display: block;
      min-height: 100%;
      height: 100%;
    }
    .join {
      box-sizing: border-box;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: clamp(24px, 6vw, 96px);
      min-height: 100%;
      padding: clamp(16px, 4vw, 48px);
      background: radial-gradient(ellipse at 30% 40%, rgba(127, 82, 255, 0.28), transparent 60%), #19191c;
    }
    .qr-side {
      --qr-size: min(68vh, 44vw);
      --qr-link-size: clamp(16px, 2.2vw, 28px);
      padding: clamp(12px, 2vw, 24px);
      border-radius: 24px;
      background: rgba(255, 255, 255, 0.04);
      box-shadow: 0 0 0 2px rgba(127, 82, 255, 0.5), 0 24px 60px rgba(0, 0, 0, 0.5);
    }
    .text-side {
      display: flex;
      flex-direction: column;
      gap: 16px;
      max-width: 560px;
    }
    .eyebrow {
      margin: 0;
      color: #8c8f97;
      font-size: clamp(13px, 1.4vw, 18px);
    }
    .title {
      margin: 0;
      font-family: 'Silkscreen', monospace;
      font-size: clamp(28px, 3.6vw, 60px);
      line-height: 1;
      color: #ffffff;
    }
    .pitch,
    .rule {
      margin: 0;
      font-size: clamp(16px, 2vw, 26px);
      line-height: 1.45;
      color: #dfe1e5;
    }
    .rule {
      color: #b89cff;
    }
    .kodee {
      width: clamp(80px, 10vw, 140px);
    }
    .back {
      color: #8c8f97;
      font-size: 14px;
      text-decoration: none;
    }
    .back:hover {
      color: #ffffff;
    }
    @media (max-width: 760px) {
      .join {
        flex-direction: column;
        justify-content: flex-start;
        text-align: center;
      }
      .qr-side {
        --qr-size: min(72vw, 50vh);
      }
      .text-side {
        align-items: center;
      }
    }
  `,
})
export class JoinPage {
  protected readonly questionCount = QUESTIONS_PER_SESSION;
}
