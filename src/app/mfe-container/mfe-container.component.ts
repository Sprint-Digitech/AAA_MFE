import { Component, OnDestroy, OnInit, ViewChild, ElementRef, HostListener } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, NavigationEnd, Router } from '@angular/router';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { environment } from '../_helpers/environment';
import { Subscription } from 'rxjs';
import { filter } from 'rxjs/operators';
import { ThemeService } from '../shared/services/theme.service';

@Component({
  selector: 'app-mfe-container',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div style="height: 100%; width: 100%; border: none; overflow: hidden;">
      <div *ngIf="nestedShellError" style="padding:24px;font-family:inherit;color:#b42318;">
        <h3 style="margin:0 0 8px;">This module could not be opened</h3>
        <p style="margin:0 0 6px;">The module address <b>{{ nestedShellError }}</b> is serving the main Fovestta app instead of the module itself.</p>
        <p style="margin:0;">Ask your administrator to check that the module front-end build is deployed in that server folder.</p>
      </div>
      <iframe #mfeIframe
              *ngIf="safeUrl" 
              [src]="safeUrl" 
              style="width: 100%; height: 100%; border: none;"
              frameborder="0"
              (load)="onIframeLoad()">
      </iframe>
    </div>
  `,
  styles: [`
    :host {
      display: block;
      width: 100%;
      /* --sg-h: height of the screen guide strip above the outlet (0 when there is none) */
      height: calc(100% - var(--sg-h, 0px));
      overflow: hidden;
    }
  `]
})
export class MfeContainerComponent implements OnInit, OnDestroy {
  @ViewChild('mfeIframe') mfeIframe!: ElementRef<HTMLIFrameElement>;
  safeUrl: SafeResourceUrl | null = null;
  mfeUrl: string = '';
  /** Set when this shell is itself inside a shell frame (a module URL served the shell): loading the iframe would nest forever. */
  nestedShellError: string | null = null;

  private subscription = new Subscription();
  // The iframe content themes itself, so the shell must not invert this area.
  private releaseNative?: () => void;

  constructor(private route: ActivatedRoute, private router: Router, private sanitizer: DomSanitizer, private themeService: ThemeService) { }

  ngOnInit() {
    this.releaseNative = this.themeService.claimNative();
    // Listen for requests from the MFE (e.g., requesting the token)
    window.addEventListener('message', (event) => {
      if (event.data && event.data.type === 'REQUEST_TOKEN') {
        console.log('[MfeContainer] MFE requested token, sending...');
        this.sendTokenToMfe();
      }
    });

    // Handle the initial load of this component.
    this.handleNavigation();

    // Several matcher-based routes in app.routes.ts (Salary, ALMS, Inventory) consume
    // every URL segment before reaching their leaf '**' child route, so Angular reuses
    // this same MfeContainerComponent instance across sibling menu clicks within that
    // matcher block — ActivatedRoute.url/.data then never emit again (same instance
    // and identical resolved route config each time), leaving the iframe frozen on
    // stale content until a manual refresh. Router.events -> NavigationEnd fires on
    // every completed navigation regardless of route reuse, so drive updates from that.
    this.subscription.add(
      this.router.events.pipe(
        filter(event => event instanceof NavigationEnd)
      ).subscribe(() => this.handleNavigation())
    );
  }

  ngOnDestroy() {
    this.releaseNative?.();
    this.subscription.unsubscribe();
  }

  private handleNavigation() {
    const mfeBaseUrl = this.route.snapshot.data['mfeUrl'] || environment.authMfeUrl;
    this.updateIframeSrc(mfeBaseUrl);
  }

  onIframeLoad() {
    console.log('[MfeContainer] Iframe loaded, sending token...');
    // Small delay to ensure the MFE has initialized its message listener
    setTimeout(() => {
      this.sendTokenToMfe();
      this.themeService.broadcast();
    }, 500);
  }

  private sendTokenToMfe() {
    if (this.mfeIframe && this.mfeIframe.nativeElement.contentWindow) {
      const token = sessionStorage.getItem('token');
      const user = sessionStorage.getItem('user');
      const tenantSchema = sessionStorage.getItem('tenantSchema');

      if (token) {
        let parsedToken;
        try {
          // If the token is stored as a JSON string (with quotes), parse it.
          // Otherwise, use the raw string (standard JWT).
          parsedToken = JSON.parse(token);
        } catch (e) {
          parsedToken = token;
        }

        let parsedUser = null;
        try {
          parsedUser = user ? JSON.parse(user) : null;
        } catch (e) {
          console.warn('[MfeContainer] Failed to parse user from session storage', e);
        }

        this.mfeIframe.nativeElement.contentWindow.postMessage({
          type: 'SET_TOKEN',
          token: parsedToken,
          user: parsedUser,
          tenantSchema: tenantSchema
        }, '*');
      }
    }
  }

  /** True when a same-origin ancestor window is also the Fovestta shell (main.ts sets __fvShell). */
  private insideAnotherShell(): boolean {
    try {
      let w: Window = window;
      while (w.parent && w.parent !== w) {
        w = w.parent;
        try { if ((w as any).__fvShell) return true; } catch { /* cross-origin ancestor */ }
      }
    } catch { /* ignore */ }
    return false;
  }

  private updateIframeSrc(mfeBaseUrl: string) {
    // z146: a module URL that serves the shell makes every level boot the shell again and frame itself → endless
    // GetCompany/GetUserMenus loop. Stop here and say what is wrong instead.
    if (this.insideAnotherShell()) {
      this.nestedShellError = mfeBaseUrl;
      this.safeUrl = null;
      console.error('[MfeContainer] Module URL serves the shell, not the module — not loading the frame:', mfeBaseUrl);
      try { window.parent.postMessage({ type: 'FV_NESTED_SHELL', mfeBaseUrl }, '*'); } catch { /* ignore */ }
      return;
    }
    const isLocal = window.location.hostname === 'localhost';
    const currentPath = window.location.pathname;
    const currentHash = window.location.hash;
    // In hash routing the query lives inside the hash (#/path?x=1), not in location.search;
    // keep it so MFE screens opened with parameters (e.g. the CTC screen in offer mode) receive them.
    const hashQueryAt = currentHash.indexOf('?');
    const currentSearch = window.location.search || (hashQueryAt >= 0 ? currentHash.substring(hashQueryAt) : '');
    let targetUrl = mfeBaseUrl;

    // Define potential shell bases to strip
    const shellBases = ['/Gateway/dist', '/Auth/dist'];
    let relativePath = '';

    // Check hash first (main way routes are passed in hash mode)
    if (currentHash.startsWith('#/')) {
      relativePath = currentHash.substring(1).split('?')[0];
    } else {
      // Fallback to pathname
      relativePath = currentPath;
      for (const base of shellBases) {
        if (currentPath.startsWith(base)) {
          relativePath = currentPath.substring(base.length);
          break;
        }
      }
    }

    if (relativePath && relativePath !== '/' && relativePath !== '/dashboard') {
      const normalizedBase = mfeBaseUrl.endsWith('/') ? mfeBaseUrl.slice(0, -1) : mfeBaseUrl;
      const cleanPath = relativePath.startsWith('/') ? relativePath.substring(1) : relativePath;

      // If we are on production/test, we MUST use /#/ to trigger MFE's internal router
      targetUrl = isLocal
        ? `${normalizedBase}/${cleanPath}${currentSearch}`
        : `${normalizedBase}/#/${cleanPath}${currentSearch}`;
    } else if (!isLocal && !mfeBaseUrl.includes('#')) {
      // Default to adding a hash if missing in production to prevent blank pages on base URL
      targetUrl = mfeBaseUrl.endsWith('/') ? mfeBaseUrl + '#/' : mfeBaseUrl + '/#/';
    }

    // The shell address was only brought in step with a screen the MFE opened itself (PROGRESS_NAVIGATED in
    // app.component): the iframe already shows it, so remember the URL without reloading the frame.
    const nav = this.router.lastSuccessfulNavigation;
    if (this.mfeUrl && nav?.trigger === 'imperative' && nav.extras?.state?.['mfeRouteSync']) {
      this.mfeUrl = targetUrl;
      return;
    }

    console.log('[MfeContainer] Updating Iframe Src to:', targetUrl);

    // Only update if changed to prevent unnecessary reloads
    if (this.mfeUrl !== targetUrl) {
      this.mfeUrl = targetUrl;
      this.safeUrl = this.sanitizer.bypassSecurityTrustResourceUrl(targetUrl);
    }
  }
}

