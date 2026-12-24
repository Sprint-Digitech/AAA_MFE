import { Component, ElementRef, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { Subscription, filter } from 'rxjs';
import { SCREEN_GUIDE, ScreenGuideEntry } from '../../screen-guide.data';

const HIDDEN_KEY = 'fv.screenGuide.hidden';

/**
 * The strip above every screen: "Group > Screen name", what the screen does and - for screens you
 * configure - how to set it up, with links to the related screens. Text comes from screen-guide.data.ts
 * (generated from Scripts/MenuCleanup_z51/menu-spec.js, the same file that names the menus), so the
 * guide always matches the sidebar. A user can hide it per screen; a small "About this screen" chip
 * brings it back.
 *
 * Sits above the router outlet. Its height is published as --sg-h on the content area so the MFE
 * iframe (height 100%) shrinks by that much instead of making the area scroll.
 */
@Component({
  selector: 'app-screen-guide',
  standalone: true,
  imports: [CommonModule, RouterLink, MatIconModule],
  template: `
    <div class="sg" *ngIf="entry && !hidden">
      <mat-icon class="sg-i">info</mat-icon>
      <div class="sg-body">
        <div class="sg-head"><span class="sg-crumb" *ngIf="entry.group">{{ entry.group }} &rsaquo;</span> <b>{{ entry.title }}</b></div>
        <div class="sg-what">{{ entry.what }}</div>
        <div class="sg-setup" *ngIf="open && entry.setup?.length">
          <div class="sg-label">How to set it up</div>
          <ol><li *ngFor="let s of entry.setup">{{ s }}</li></ol>
        </div>
      </div>
      <div class="sg-actions">
        <button type="button" class="sg-btn" *ngIf="entry.setup?.length" (click)="open = !open">{{ open ? 'Hide setup' : 'How to set it up' }}</button>
        <a class="sg-btn" *ngFor="let r of entry.related" [routerLink]="r">{{ titleOf(r) }} &rarr;</a>
        <button type="button" class="sg-x" title="Hide this help on this screen" aria-label="Hide this help" (click)="hide()">&times;</button>
      </div>
    </div>
    <div class="sg-chip-row" *ngIf="entry && hidden">
      <button type="button" class="sg-chip" (click)="show()" title="What this screen does"><mat-icon>info</mat-icon> About this screen</button>
    </div>
  `,
  styles: [`
    :host { display: flow-root; }
    .sg { display: flex; align-items: flex-start; gap: 10px; margin: 12px 16px 4px; padding: 10px 12px;
      border: 1px solid var(--fv-border, #e5e7eb); border-radius: 12px; background: var(--fv-accent-soft, #eef2ff);
      color: var(--fv-text, #1f2937); font-size: 13px; line-height: 1.45; }
    .sg-i { color: var(--fv-accent-text, #4f46e5); font-size: 20px; width: 20px; height: 20px; flex: none; margin-top: 1px; }
    .sg-body { flex: 1; min-width: 0; }
    .sg-head { font-size: 13.5px; }
    .sg-crumb { opacity: .7; }
    .sg-what { opacity: .85; }
    .sg-setup { margin-top: 6px; }
    .sg-label { font-weight: 600; font-size: 12px; text-transform: uppercase; letter-spacing: .04em; opacity: .75; }
    .sg-setup ol { margin: 4px 0 0 18px; padding: 0; }
    .sg-actions { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; justify-content: flex-end; flex: none; max-width: 45%; }
    .sg-btn { height: 28px; padding: 0 10px; border-radius: 8px; border: 1px solid var(--fv-border-strong, #d0d5dd);
      background: var(--fv-surface, #fff); color: var(--fv-accent-text, #4f46e5); font: inherit; font-size: 12.5px;
      font-weight: 600; cursor: pointer; text-decoration: none; display: inline-flex; align-items: center; white-space: nowrap; }
    .sg-btn:hover { background: var(--fv-surface-solid, #f9fafb); }
    .sg-x { border: none; background: transparent; color: inherit; opacity: .6; font-size: 20px; line-height: 1; cursor: pointer; padding: 0 4px; }
    .sg-x:hover { opacity: 1; }
    .sg-chip-row { display: flex; justify-content: flex-end; margin: 6px 16px 0; }
    .sg-chip { display: inline-flex; align-items: center; gap: 4px; height: 24px; padding: 0 8px; border-radius: 12px;
      border: 1px solid var(--fv-border, #e5e7eb); background: var(--fv-surface, #fff); color: var(--fv-accent-text, #4f46e5);
      font: inherit; font-size: 12px; cursor: pointer; }
    .sg-chip mat-icon { font-size: 15px; width: 15px; height: 15px; }
    @media (max-width: 760px) { .sg { flex-wrap: wrap; } .sg-actions { max-width: none; width: 100%; justify-content: flex-start; } }
  `],
})
export class ScreenGuideComponent implements OnInit, OnDestroy {
  entry: ScreenGuideEntry | null = null;
  hidden = false;
  open = false;
  private key = '';
  private sub?: Subscription;
  private resize?: ResizeObserver;

  constructor(private router: Router, private host: ElementRef<HTMLElement>) { }

  ngOnInit(): void {
    this.update(this.router.url);
    this.sub = this.router.events.pipe(filter(e => e instanceof NavigationEnd))
      .subscribe(e => this.update((e as NavigationEnd).urlAfterRedirects || (e as NavigationEnd).url));
    if (typeof ResizeObserver !== 'undefined') {
      this.resize = new ResizeObserver(() => this.publishHeight());
      this.resize.observe(this.host.nativeElement);
    }
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
    this.resize?.disconnect();
    this.host.nativeElement.parentElement?.style.removeProperty('--sg-h');
  }

  static keyOf(url: string): string {
    let path = (url || '').split(/[?#;]/)[0];
    try { path = decodeURIComponent(path); } catch { /* keep as is */ }
    return path.replace(/^\/+/, '').replace(/\/+$/, '').toLowerCase();
  }

  private update(url: string): void {
    this.key = ScreenGuideComponent.keyOf(url);
    this.entry = SCREEN_GUIDE[this.key] || null;
    this.hidden = this.hiddenKeys().includes(this.key);
    this.open = false;
    setTimeout(() => this.publishHeight());
  }

  titleOf(path: string): string {
    return SCREEN_GUIDE[ScreenGuideComponent.keyOf(path)]?.title || path;
  }

  hide(): void { this.setHidden(true); }
  show(): void { this.setHidden(false); }

  private setHidden(on: boolean): void {
    const keys = this.hiddenKeys().filter(k => k !== this.key);
    if (on) keys.push(this.key);
    try { localStorage.setItem(HIDDEN_KEY, JSON.stringify(keys)); } catch { /* private mode */ }
    this.hidden = on;
    setTimeout(() => this.publishHeight());
  }

  private hiddenKeys(): string[] {
    try { const v = JSON.parse(localStorage.getItem(HIDDEN_KEY) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; }
  }

  private publishHeight(): void {
    const parent = this.host.nativeElement.parentElement;
    if (parent) parent.style.setProperty('--sg-h', `${this.host.nativeElement.offsetHeight}px`);
  }
}
