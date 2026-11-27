import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { EnvironmentUrlService } from '../../shared/services/environment-url.service';
import { NotificationService } from '../../shared/services/notification.service';
import { ThemeService } from '../../shared/services/theme.service';

interface MailSettings {
  smtpEnabled: boolean;
  host: string | null;
  port: number;
  enableSsl: boolean;
  username: string | null;
  password?: string | null;
  clearPassword?: boolean;
  hasPassword?: boolean;
  fromEmail: string | null;
  fromName: string | null;
  leaveRequestEmails: boolean;
  regularizationRequestEmails: boolean;
  updatedUtc?: string | null;
  updatedBy?: string | null;
  defaultFromEmail?: string | null;
}

const PRESETS: { name: string; host: string; port: number; help: string }[] = [
  { name: 'Gmail / Google Workspace', host: 'smtp.gmail.com', port: 587,
    help: 'Use the full email address as the user name and an App Password (Google Account > Security > 2-Step Verification > App passwords), not the normal password.' },
  { name: 'Microsoft 365 / Outlook', host: 'smtp.office365.com', port: 587,
    help: 'Use the mailbox address and its password. SMTP AUTH must be allowed for this mailbox in the Microsoft 365 admin centre.' },
  { name: 'Zoho Mail', host: 'smtp.zoho.in', port: 587,
    help: 'Use the full email address and an application-specific password (Zoho > My Account > Security > App Passwords).' },
];

/** Settings > Email Settings: the company's own sender for every Fovestta email, and leave / regularization request emails. Admins only; the API checks it. */
@Component({
  standalone: true,
  selector: 'app-email-settings',
  imports: [CommonModule, FormsModule],
  template: `
    <div class="em-page">
      <header>
        <h1>Email settings</h1>
        <p>Choose which emails Fovestta sends for leave and regularization, and which mailbox your company's emails come from.</p>
      </header>

      <div class="banner err" *ngIf="error">{{ error }}</div>
      <div class="muted" *ngIf="loading">Loading…</div>

      <ng-container *ngIf="!loading && s">
        <section class="card">
          <h2>Request emails</h2>
          <p class="small muted">Approvers get an email for each new request (the same people who get the app notification:
            the employee's managers and Admin / HR). The employee gets an email when it is approved or rejected.</p>
          <label class="switch-row">
            <input type="checkbox" [(ngModel)]="s.leaveRequestEmails" />
            <span><b>Leave requests</b><small>New leave request to approvers; approved / rejected to the employee</small></span>
          </label>
          <label class="switch-row">
            <input type="checkbox" [(ngModel)]="s.regularizationRequestEmails" />
            <span><b>Regularization requests</b><small>New regularization request to approvers; approved / rejected to the employee</small></span>
          </label>
        </section>

        <section class="card">
          <h2>Send emails from your company's mailbox</h2>
          <p class="small muted">
            When this is on, every email Fovestta sends to your employees (welcome and password emails, OTPs, leave and
            regularization emails, payslip and report emails, reminders) comes from your own address.
            When it is off they come from {{ s.defaultFromEmail ? s.defaultFromEmail : "Fovestta's mail server" }}.</p>
          <label class="switch-row">
            <input type="checkbox" [(ngModel)]="s.smtpEnabled" />
            <span><b>Use our own mail server (SMTP)</b></span>
          </label>

          <ng-container *ngIf="s.smtpEnabled">
            <div class="presets">
              <button type="button" *ngFor="let p of presets" [class.on]="preset === p.name" (click)="pick(p)">{{ p.name }}</button>
            </div>
            <p class="small" *ngIf="presetHelp">{{ presetHelp }}</p>
            <div class="grid">
              <label class="f"><span>SMTP server</span><input [(ngModel)]="s.host" placeholder="smtp.gmail.com" /></label>
              <label class="f"><span>Port</span><input type="number" [(ngModel)]="s.port" min="1" max="65535" />
                <small>587 (STARTTLS) is recommended. Port 465 is not supported.</small></label>
              <label class="f"><span>User name</span><input [(ngModel)]="s.username" placeholder="hr@yourcompany.com" autocomplete="off" /></label>
              <label class="f"><span>Password / app password</span>
                <input type="password" [(ngModel)]="s.password" [placeholder]="s.hasPassword ? 'Saved (leave blank to keep)' : ''" autocomplete="new-password" /></label>
              <label class="f"><span>Send from (email address)</span><input [(ngModel)]="s.fromEmail" placeholder="hr@yourcompany.com" /></label>
              <label class="f"><span>Sender name</span><input [(ngModel)]="s.fromName" placeholder="Acme HR" maxlength="200" /></label>
            </div>
            <label class="check"><input type="checkbox" [(ngModel)]="s.enableSsl" /><span>Use a secure connection (TLS)</span></label>
          </ng-container>

          <div class="act-row">
            <input class="test-to" [(ngModel)]="testTo" placeholder="Send a test to…" type="email" />
            <button type="button" class="ghost" [disabled]="busy || !testTo" (click)="test()">{{ testing ? 'Sending…' : 'Send test email' }}</button>
          </div>
          <p class="small muted">The test uses the settings on this screen, so you can check them before saving.</p>
        </section>

        <div class="act-row end">
          <span class="small muted" *ngIf="s.updatedUtc">Last saved {{ s.updatedUtc + 'Z' | date: 'd MMM y, h:mm a' }}{{ s.updatedBy ? ' by ' + s.updatedBy : '' }}</span>
          <button type="button" class="primary" [disabled]="busy" (click)="save()">{{ saving ? 'Saving…' : 'Save' }}</button>
        </div>
      </ng-container>
    </div>
  `,
  styles: [`
    :host { display: block; background: var(--fv-surface-2, #f6f7fb); min-height: 100%; color: var(--fv-text, #1f2937); }
    .em-page { max-width: 880px; margin: 0 auto; padding: 24px 16px 60px; }
    h1 { margin: 0 0 6px; font-size: 24px; } header p { margin: 0 0 18px; color: var(--fv-text-2, #4b5563); }
    .card { background: var(--fv-surface-solid, #fff); border: 1px solid var(--fv-border, #e5e7eb); border-radius: 14px; padding: 18px; margin-bottom: 14px; }
    h2 { margin: 0 0 8px; font-size: 16px; }
    .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 12px 14px; margin: 8px 0 4px; }
    label.f { display: flex; flex-direction: column; gap: 5px; font-size: 12.5px; font-weight: 600; color: var(--fv-text-2, #4b5563); }
    label.f small { font-weight: 400; color: var(--fv-text-3, #6b7280); }
    input:not([type=checkbox]) { height: 38px; padding: 0 10px; border: 1px solid var(--fv-border-strong, #d1d5db); border-radius: 9px; font: inherit;
      font-weight: 400; color: var(--fv-text, #111827); background: var(--fv-surface-solid, #fff); min-width: 0; }
    .switch-row { display: flex; gap: 10px; align-items: flex-start; padding: 10px 0; border-top: 1px solid var(--fv-border, #eef0f3); cursor: pointer; }
    .switch-row input { height: 18px; width: 18px; margin-top: 2px; flex: none; }
    .switch-row span { display: flex; flex-direction: column; gap: 2px; font-size: 14px; }
    .switch-row small { color: var(--fv-text-3, #6b7280); font-size: 12.5px; }
    .check { display: flex; gap: 8px; align-items: center; font-size: 13.5px; margin: 8px 0; }
    .check input { height: 16px; width: 16px; }
    .presets { display: flex; gap: 8px; flex-wrap: wrap; margin: 8px 0; }
    .presets button { padding: 6px 14px; border-radius: 999px; border: 1px solid var(--fv-border-strong, #d1d5db); background: transparent; cursor: pointer; color: inherit; }
    .presets button.on { border-color: var(--fv-accent, #4f46e5); background: var(--fv-accent-soft, #eef2ff); color: var(--fv-accent-text, #4338ca); }
    .act-row { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; margin-top: 10px; } .act-row.end { justify-content: flex-end; }
    .test-to { flex: 1 1 220px; max-width: 320px; }
    button.primary, button.ghost { height: 40px; padding: 0 20px; border-radius: 10px; font-weight: 600; cursor: pointer; }
    button.primary { border: none; background: var(--fv-accent, #4f46e5); color: #fff; }
    button.ghost { border: 1px solid var(--fv-border-strong, #d1d5db); background: transparent; color: var(--fv-accent-text, #4338ca); }
    button:disabled { opacity: .55; cursor: default; }
    .small { font-size: 12.5px; } .muted { color: var(--fv-text-3, #6b7280); }
    .banner.err { padding: 12px 14px; border-radius: 12px; background: var(--fv-danger-soft, #fef2f2); color: var(--fv-danger, #b91c1c); margin-bottom: 12px; }
  `]
})
export class EmailSettingsComponent implements OnInit {
  s?: MailSettings;
  presets = PRESETS;
  preset = '';
  presetHelp = '';
  loading = true;
  saving = false;
  testing = false;
  error = '';
  testTo = '';

  get busy(): boolean { return this.saving || this.testing; }

  private readonly http = inject(HttpClient);
  private readonly env = inject(EnvironmentUrlService);
  private readonly notify = inject(NotificationService);
  private readonly release = (() => {
    const r = inject(ThemeService).claimNative();
    inject(DestroyRef).onDestroy(r);
    return r;
  })();

  private get api() { return `${this.env.hrmsAuthZUrlAddress}/api/TenantMailSettings`; }

  ngOnInit(): void {
    this.http.get<MailSettings>(this.api).subscribe({
      next: s => { this.s = { ...s, port: s.port || 587, password: '' }; this.loading = false; },
      error: err => {
        this.loading = false;
        this.error = err?.status === 403 ? (err?.error?.message || 'Only administrators can manage email settings.') : this.msg(err, 'Could not load the email settings.');
      }
    });
  }

  pick(p: { name: string; host: string; port: number; help: string }): void {
    if (!this.s) return;
    this.preset = p.name;
    this.presetHelp = p.help;
    this.s.host = p.host;
    this.s.port = p.port;
    this.s.enableSsl = true;
  }

  test(): void {
    if (!this.s) return;
    this.testing = true;
    this.http.post<{ message: string }>(`${this.api}/Test`, { ...this.s, to: this.testTo }).subscribe({
      next: r => { this.testing = false; this.notify.showSuccess(r?.message || 'Test email sent'); },
      error: err => { this.testing = false; this.notify.showError(this.msg(err, 'The test email could not be sent.')); }
    });
  }

  save(): void {
    if (!this.s) return;
    this.saving = true;
    this.error = '';
    this.http.put<{ message: string }>(this.api, this.s).subscribe({
      next: r => {
        this.saving = false;
        this.notify.showSuccess(r?.message || 'Email settings saved');
        this.ngOnInit();
      },
      error: err => { this.saving = false; this.error = this.msg(err, 'Could not save the email settings.'); }
    });
  }

  private msg(err: any, fallback: string): string { return err?.error?.message || fallback; }
}
