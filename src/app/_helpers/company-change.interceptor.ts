import { Injectable } from '@angular/core';
import { HttpEvent, HttpHandler, HttpInterceptor, HttpRequest, HttpResponse } from '@angular/common/http';
import { Observable, tap } from 'rxjs';
import { CompanySwitcherService } from '../shared/services/company-switcher.service';

/**
 * After a successful POST/PUT/PATCH/DELETE to the company / branch / role-assignment APIs,
 * tells the header company switcher to reload its list (CompanySwitcherService.companiesChanged$),
 * so a company or branch added/edited on any screen shows in the switcher immediately.
 */
@Injectable()
export class CompanyChangeInterceptor implements HttpInterceptor {
  private static readonly WATCH = /\/api\/company-branch\/|\/api\/hrmsauthz\/(assign|update|remove|delete|employee-?role)|\/api\/Roles?\/|EmployeeRole/i;

  constructor(private switcher: CompanySwitcherService) {}

  intercept(req: HttpRequest<any>, next: HttpHandler): Observable<HttpEvent<any>> {
    const watch = req.method !== 'GET' && CompanyChangeInterceptor.WATCH.test(req.url);
    if (!watch) return next.handle(req);
    return next.handle(req).pipe(
      tap(ev => {
        if (ev instanceof HttpResponse && ev.status >= 200 && ev.status < 300) this.switcher.notifyCompaniesChanged();
      })
    );
  }
}
