import { Injectable } from '@angular/core';
import {
  HttpInterceptor,
  HttpRequest,
  HttpHandler,
  HttpEvent,
} from '@angular/common/http';
import { Observable } from 'rxjs';

@Injectable()
export class TenantInterceptor implements HttpInterceptor {
  constructor() { }

  /** TenantSchema claim of the signed-in user's token: used when session storage has no tenantSchema
   *  (otherwise every call went to the "dbo" template - e.g. Branch Details leave types 500'd). */
  private tenantFromToken(): string | null {
    try {
      let raw: any = sessionStorage.getItem('token') || localStorage.getItem('token');
      if (!raw) return null;
      if (raw.trim().startsWith('{') || raw.trim().startsWith('"')) {
        const parsed = JSON.parse(raw);
        raw = typeof parsed === 'string' ? parsed : (parsed?.token || parsed?.accessToken || parsed?.jwtToken || '');
      }
      const parts = String(raw).split('.');
      if (parts.length !== 3) return null;
      const payload = JSON.parse(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/')));
      const schema = payload?.TenantSchema;
      return schema && String(schema).toLowerCase() !== 'dbo' ? String(schema) : null;
    } catch {
      return null;
    }
  }

  intercept(
    req: HttpRequest<any>,
    next: HttpHandler
  ): Observable<HttpEvent<any>> {
    // Always use 'dbo' for GetAllRegisteredEmails/GetAllEmployeeEmails APIs
    const isAlwaysDbo = req.url.includes('GetAllRegisteredEmails') || req.url.includes('GetAllEmployeeEmails');
    const tenantId = isAlwaysDbo
      ? 'dbo'
      : sessionStorage.getItem('tenantSchema') || this.tenantFromToken() || 'dbo';
    console.log('Tenant ID:', tenantId);

    // Clone request with tenant schema header
    const modifiedReq = req.clone({
      setHeaders: { 'X-Tenant-Schema': tenantId },
    });

    return next.handle(modifiedReq);
  }
}
