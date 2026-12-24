import { Component, ViewChild, ElementRef, AfterViewChecked } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import { AiAgentService, ChatHistoryMessage, AgentChatResponse, AgentChatRequest, AgentAttachment } from '../shared/services/ai-agent.service';

interface DisplayMessage {
  role: 'user' | 'assistant';
  content: string;
  data?: any;
  timestamp: Date;
  loading?: boolean;
  /** Write waiting for Confirm/Cancel; cleared once answered. */
  pendingActionId?: string;
}

const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024;

@Component({
  selector: 'app-ai-agent',
  standalone: true,
  imports: [CommonModule, FormsModule, MatIconModule],
  templateUrl: './ai-agent.component.html',
  styleUrls: ['./ai-agent.component.scss'],
})
export class AiAgentComponent implements AfterViewChecked {
  @ViewChild('messagesEnd') messagesEnd!: ElementRef;

  isOpen = false;
  userInput = '';
  messages: DisplayMessage[] = [];
  isLoading = false;
  history: ChatHistoryMessage[] = [];
  private branchId: string | undefined;
  /** File picked with 📎; sent with each message until the action runs or is cancelled. */
  attachment: AgentAttachment | null = null;

  private shouldScroll = false;

  constructor(private agentService: AiAgentService) {
    try {
      const user = JSON.parse(sessionStorage.getItem('user') || '{}');
      // Login response stores it as branchID (camelCase of BranchID)
      this.branchId = user?.branchID ?? user?.BranchID ?? user?.branchId ?? undefined;
    } catch {}
  }

  ngAfterViewChecked() {
    if (this.shouldScroll) {
      this.scrollToBottom();
      this.shouldScroll = false;
    }
  }

  toggleChat() {
    this.isOpen = !this.isOpen;
    if (this.isOpen && this.messages.length === 0) {
      this.messages.push({
        role: 'assistant',
        content:
          'Namaste! 👋 Main aapka HRMS AI Agent hun.\n\nAap mujhse pooch sakte hain:\n• Salary / PF / ESI / TDS report\n• Attendance, leave apply / approve, regularization\n• Employee profile, details update, documents (📎), CTC, increment\n\nHar save se pehle preview aayega — Confirm dabane par hi save hoga.\n\nExample: "March 2026 ki salary report do"',
        timestamp: new Date(),
      });
    }
  }

  sendMessage() {
    const text = this.userInput.trim();
    if (!text || this.isLoading) return;

    const shown = this.attachment ? `${text}\n📎 ${this.attachment.fileName}` : text;
    this.userInput = '';
    this.send({ message: text }, shown, text, false);
  }

  /** Answer a previewed write. Only these buttons can confirm; typing "yes" never does. */
  respondToAction(msg: DisplayMessage, confirm: boolean) {
    if (!msg.pendingActionId || this.isLoading) return;
    const id = msg.pendingActionId;
    msg.pendingActionId = undefined;
    const label = confirm ? 'Confirm' : 'Cancel';
    this.send({ message: label, confirm, pendingActionId: id }, label, label, true);
  }

  onFileSelected(event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    if (file.size > MAX_ATTACHMENT_BYTES) {
      this.messages.push({
        role: 'assistant',
        content: `File bahut badi hai (${(file.size / 1048576).toFixed(1)} MB). 5 MB tak ki file bhejein.`,
        timestamp: new Date(),
      });
      this.shouldScroll = true;
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      this.attachment = { fileName: file.name, base64: String(reader.result ?? '') };
    };
    reader.readAsDataURL(file);
  }

  removeAttachment() {
    this.attachment = null;
  }

  private send(base: Partial<AgentChatRequest>, shown: string, historyText: string, isDecision: boolean) {
    this.messages.push({ role: 'user', content: shown, timestamp: new Date() });
    this.isLoading = true;
    this.shouldScroll = true;

    // Any older preview is superseded by a new message.
    if (!isDecision) this.messages.forEach((m) => (m.pendingActionId = undefined));

    const loadingMsg: DisplayMessage = {
      role: 'assistant',
      content: '',
      timestamp: new Date(),
      loading: true,
    };
    this.messages.push(loadingMsg);

    const request: AgentChatRequest = {
      message: base.message ?? '',
      history: this.history,
      branchId: this.branchId,
      confirm: base.confirm,
      pendingActionId: base.pendingActionId,
      attachment: this.attachment ?? undefined,
    };

    this.agentService.chat(request).subscribe({
      next: (res: AgentChatResponse) => {
        this.messages = this.messages.filter((m) => !m.loading);
        this.isLoading = false;

        const content = res.clarificationNeeded
          ? res.clarificationQuestion ?? 'Kuch aur information chahiye.'
          : res.humanResponse || (res.error ?? 'Koi data nahi mila.');

        this.messages.push({
          role: 'assistant',
          content,
          data: res.data,
          timestamp: new Date(),
          pendingActionId: res.pendingActionId || undefined,
        });

        // The file stays attached through clarifications and the preview; once the
        // action is confirmed or cancelled it has been used (or dropped).
        if (isDecision) this.attachment = null;

        this.history.push({ role: 'user', content: historyText });
        this.history.push({ role: 'assistant', content });
        if (this.history.length > 12) this.history = this.history.slice(-12);

        this.shouldScroll = true;
      },
      error: () => {
        this.messages = this.messages.filter((m) => !m.loading);
        this.isLoading = false;
        this.messages.push({
          role: 'assistant',
          content: 'Sorry, kuch error aa gayi. Thodi der baad try karein.',
          timestamp: new Date(),
        });
        this.shouldScroll = true;
      },
    });
  }

  onKeydown(event: KeyboardEvent) {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      this.sendMessage();
    }
  }

  hasTableData(data: any): boolean {
    return Array.isArray(data) && data.length > 0;
  }

  getTableKeys(data: any[]): string[] {
    if (!data?.length) return [];
    return Object.keys(data[0]).filter((k) => {
      const v = data[0][k];
      return typeof v !== 'object' && !k.toLowerCase().endsWith('id');
    }).slice(0, 6);
  }

  getCellValue(row: unknown, key: string): string {
    const r = row as Record<string, unknown>;
    const v = r[key];
    if (v == null) return '—';
    if (typeof v === 'number') return v.toLocaleString('en-IN');
    return String(v);
  }

  getEmployeeName(row: unknown): string {
    const r = row as Record<string, any>;
    const d = r['employeeBasicDetail'];
    if (!d) return '';
    const first = d['employeeFirstName'] ?? '';
    const last = d['employeeLastName'] ?? '';
    return `${first} ${last}`.trim();
  }

  clearChat() {
    this.messages = [];
    this.history = [];
    this.attachment = null;
  }

  private scrollToBottom() {
    try {
      this.messagesEnd?.nativeElement?.scrollIntoView({ behavior: 'smooth' });
    } catch {}
  }
}
