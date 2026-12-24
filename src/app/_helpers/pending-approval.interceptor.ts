import { Injectable, Injector } from '@angular/core';
import { HttpErrorResponse, HttpEvent, HttpHandler, HttpInterceptor, HttpRequest, HttpResponse } from '@angular/common/http';
import { Observable, tap } from 'rxjs';
import { NotificationService } from '../shared/services/notification.service';

/**
 * z135 maker-checker: in a company with the approval gate on, a change by HR/admin is held by the API and answered
 * 202 { code: 'PENDING_APPROVAL' }. Screens still treat that as success and usually show "Saved successfully", so
 * this shows the real outcome a moment later (replacing that toast) and tells the shell to refresh its badge.
 * z136: the same request rejected too many times is answered 409 { code: 'PENDING_BLOCKED' } until an approver
 * unblocks it; screens show a generic error, so this replaces it with the real reason.
 */
@Injectable()
export class PendingApprovalInterceptor implements HttpInterceptor {
  constructor(private injector: Injector) {}

  intercept(request: HttpRequest<unknown>, next: HttpHandler): Observable<HttpEvent<unknown>> {
    return next.handle(request).pipe(
      tap({
        next: (event) => {
          if (!(event instanceof HttpResponse) || event.status !== 202) return;
          const body: any = event.body;
          if (!body || body.code !== 'PENDING_APPROVAL') return;
          const msg = body.message || 'Sent for approval. The change will apply once it is approved.';
          setTimeout(() => {
            try { this.injector.get(NotificationService).showInfo(msg, 'Okay', 6000); } catch { /* no toast host */ }
            try { window.dispatchEvent(new CustomEvent('fv-pending-approval', { detail: { id: body.id } })); } catch { }
          }, 400);
        },
        error: (err) => {
          if (!(err instanceof HttpErrorResponse) || err.status !== 409) return;
          let body: any = err.error;
          if (typeof body === 'string') { try { body = JSON.parse(body); } catch { return; } }
          if (!body || body.code !== 'PENDING_BLOCKED') return;
          const msg = body.message || 'This request was rejected too many times and is blocked. Ask an approver to unblock it.';
          setTimeout(() => {
            try { this.injector.get(NotificationService).showError(msg, 'Okay', 8000); } catch { }
          }, 400);
        }
      })
    );
  }
}
