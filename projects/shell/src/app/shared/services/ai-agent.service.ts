import { Injectable } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable } from 'rxjs';

export interface ChatHistoryMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface AgentChatRequest {
  message: string;
  history?: ChatHistoryMessage[];
  branchId?: string;
  /** Explicit Confirm/Cancel of a pending write; the server decides, never the model. */
  confirm?: boolean;
  pendingActionId?: string;
  attachment?: AgentAttachment;
}

export interface AgentAttachment {
  fileName: string;
  /** data URI or raw base64 */
  base64: string;
}

export interface AgentChatResponse {
  success: boolean;
  humanResponse: string;
  intent: string;
  clarificationNeeded: boolean;
  clarificationQuestion?: string;
  data?: any;
  error?: string;
  /** Set when a write waits for the user's Confirm. */
  pendingActionId?: string;
}

@Injectable({ providedIn: 'root' })
export class AiAgentService {
  // Same host the shell is served from (fovestta.com, test, bubna…), so each deployment talks to its own agent.
  private readonly baseUrl = window.location.hostname === 'localhost'
    ? 'https://test.fovestta.com/auth/sdapi/api/HRMSAgent'
    : `${window.location.origin}/auth/sdapi/api/HRMSAgent`;

  constructor(private http: HttpClient) {}

  chat(request: AgentChatRequest): Observable<AgentChatResponse> {
    const token = sessionStorage.getItem('token') ?? '';
    const headers = new HttpHeaders({
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    });
    return this.http.post<AgentChatResponse>(`${this.baseUrl}/chat`, request, { headers });
  }
}
