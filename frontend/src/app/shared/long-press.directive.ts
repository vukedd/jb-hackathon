import { Directive, OnDestroy, input, output } from '@angular/core';

/** Emits `longPress` after the element is held for `holdMs` (default 3 s). Used for the hidden setup screen. */
@Directive({
  selector: '[appLongPress]',
  host: {
    '(pointerdown)': 'begin()',
    '(pointerup)': 'cancel()',
    '(pointerleave)': 'cancel()',
    '(pointercancel)': 'cancel()',
    '(contextmenu)': '$event.preventDefault()',
  },
})
export class LongPressDirective implements OnDestroy {
  readonly holdMs = input(3000);
  readonly longPress = output<void>();

  private timer: ReturnType<typeof setTimeout> | undefined;

  protected begin(): void {
    this.cancel();
    this.timer = setTimeout(() => this.longPress.emit(), this.holdMs());
  }

  protected cancel(): void {
    clearTimeout(this.timer);
    this.timer = undefined;
  }

  ngOnDestroy(): void {
    this.cancel();
  }
}
