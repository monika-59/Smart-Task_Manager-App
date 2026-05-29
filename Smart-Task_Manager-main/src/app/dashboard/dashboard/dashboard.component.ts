// dashboard.component.ts
import { Component, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterModule } from '@angular/router';
import { HttpClient, HttpClientModule, HttpHeaders } from '@angular/common/http';

interface Task {
  id: number;
  title?: string;
  priority: string;
  status: string;
  createdDate?: string;
  dueDate: string;
  percentage: number;
  remark?: string;
  taskReferenceId?: string;
  isDelayed?: boolean;
  expectedCompletionDate?: string;
  delayReason?: string;
  assignedTo?: { id: number; name: string; email?: string } | null;
  assignedBy?: { id: number; name: string } | null; 
  createdBy?: { id: number; name: string } | null;
}

interface Stats {
  total: number;
  completed: number;
  inProgress: number;
  pending: number;
  delayed: number;
}

interface StatCard {
  label: string;
  value: number;
  icon: string;
  color: string;
  bg: string;
  filter: string;
}

type FilterType = 'all' | 'completed' | 'in-progress' | 'pending' | 'delayed';
type SortType = 'date-desc' | 'date-asc' | 'priority' | 'progress';
type DateRangeType = 'all' | 'today' | 'last-month' | 'last-3-months';
type ViewMode = 'grid' | 'list';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, HttpClientModule],
  templateUrl: './dashboard.component.html',
  styleUrls: ['./dashboard.component.css']
})
export class DashboardComponent implements OnInit, OnDestroy {

  private readonly API = 'http://172.16.1.62:8080/api';

  // Data
  tasks: Task[] = [];
  filteredTasks: Task[] = [];
  stats: Stats = { total: 0, completed: 0, inProgress: 0, pending: 0, delayed: 0 };
  statCards: StatCard[] = [];

  // UI state
  loading = false;
  saving = false;
  sidebarCollapsed = false;
  viewMode: ViewMode = 'grid';

  // User info
  isAdmin = false;
  userName = 'User';
  userInitial = 'U';

  // Filters & search
  searchTerm = '';
  activeFilter: FilterType = 'all';
  sortBy: SortType = 'date-desc';
  dateRange: DateRangeType = 'all';

  // Edit modal
  editTask: Task | null = null;
  editForm: any = {};

  // Toast
  toast = { show: false, message: '', type: 'success' };
  private toastTimer: any;

  // Status options for edit form
  readonly statusOpts = [
    { value: 'Complete',   label: 'Complete',   color: '#10b981' },
    { value: 'Incomplete', label: 'In Progress', color: '#f59e0b' },
    { value: 'On Hold',    label: 'On Hold',     color: '#ef4444' },
    { value: 'To-Do',      label: 'To-Do',       color: '#3b82f6' },
  ];

  constructor(public router: Router, private http: HttpClient) {}

  ngOnInit(): void {
    this.decodeToken();
    this.loadTasks();
  }

  ngOnDestroy(): void {
    if (this.toastTimer) clearTimeout(this.toastTimer);
  }

  // ── Authentication ───────────────────────────────────────────
  private getHeaders(): HttpHeaders {
    const token = localStorage.getItem('token') ?? sessionStorage.getItem('token') ?? '';
    return new HttpHeaders({
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    });
  }

  decodeToken(): void {
    const token = localStorage.getItem('token') ?? sessionStorage.getItem('token') ?? '';
    if (!token) return;
    try {
      const parts = token.split('.');
      if (parts.length !== 3) return;
      const pad = parts[1] + '='.repeat((4 - parts[1].length % 4) % 4);
      const payload = JSON.parse(atob(pad.replace(/-/g, '+').replace(/_/g, '/')));
      this.isAdmin = payload?.role === 'ADMIN';
      this.userName = payload?.name ?? payload?.sub ?? 'User';
      this.userInitial = this.userName.charAt(0).toUpperCase();
    } catch { /* invalid token */ }
  }

  logout(): void {
    localStorage.clear();
    sessionStorage.clear();
    this.router.navigate(['/login']);
  }

  // ── Data Loading ─────────────────────────────────────────────
  loadTasks(): void {
    this.loading = true;
    this.http.get<Task[]>(`${this.API}/tasks`, { headers: this.getHeaders() }).subscribe({
      next: data => {
        this.tasks = data;
        this.applyFilters();
        this.loading = false;
      },
      error: () => {
        this.loading = false;
        this.showToast('Failed to load tasks', 'error');
      }
    });
  }

  // ── Filters ──────────────────────────────────────────────────
  applyFilters(): void {
    let result = [...this.tasks];

    // Date range
    if (this.dateRange !== 'all') {
      result = result.filter(t => this.inDateRange(t.dueDate, this.dateRange));
    }

    // Search
    const term = this.searchTerm.trim().toLowerCase();
    if (term) {
      result = result.filter(t =>
        (t.title ?? '').toLowerCase().includes(term) ||
        (t.remark ?? '').toLowerCase().includes(term) ||
        String(t.id).includes(term) ||
        (t.taskReferenceId ?? '').toLowerCase().includes(term) ||
        (t.assignedTo?.name ?? '').toLowerCase().includes(term)
      );
    }

    // Status filter
    if (this.activeFilter !== 'all') {
      result = result.filter(t => {
        const s = (t.status ?? '').toLowerCase();
        switch (this.activeFilter) {
          case 'completed':  return s === 'complete' || s === 'completed';
          case 'in-progress': return s === 'incomplete' || s.includes('progress');
          case 'pending':    return s === 'pending' || s === 'to-do' || s === 'on hold';
          case 'delayed':    return !!t.isDelayed;
          default:           return true;
        }
      });
    }

    // Sort
    result.sort((a, b) => {
      switch (this.sortBy) {
        case 'date-desc': return new Date(b.dueDate).getTime() - new Date(a.dueDate).getTime();
        case 'date-asc':  return new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime();
        case 'priority': {
          const pv = (p: string) => ({ high: 3, medium: 2, low: 1 }[(p ?? '').toLowerCase()] ?? 0);
          return pv(b.priority) - pv(a.priority);
        }
        case 'progress': return (b.percentage ?? 0) - (a.percentage ?? 0);
        default: return 0;
      }
    });

    this.filteredTasks = result;
    this.buildStats();
  }

  setFilter(filter: string): void {
    this.activeFilter = filter as FilterType;
    this.applyFilters();
  }

  resetFilters(): void {
    this.searchTerm = '';
    this.activeFilter = 'all';
    this.dateRange = 'all';
    this.sortBy = 'date-desc';
    this.applyFilters();
  }

  private inDateRange(dateStr: string, range: DateRangeType): boolean {
    const d = new Date(dateStr);
    const now = new Date(); now.setHours(0, 0, 0, 0);
    if (range === 'today') {
      const dd = new Date(d); dd.setHours(0, 0, 0, 0);
      return dd.getTime() === now.getTime();
    }
    if (range === 'last-month')    { const lm = new Date(now); lm.setMonth(lm.getMonth() - 1); return d >= lm && d <= now; }
    if (range === 'last-3-months') { const l3 = new Date(now); l3.setMonth(l3.getMonth() - 3); return d >= l3 && d <= now; }
    return true;
  }

  private buildStats(): void {
    const all = this.tasks;
    this.stats = {
      total:      all.length,
      completed:  all.filter(t => this.isCompleted(t)).length,
      inProgress: all.filter(t => ['incomplete', 'in progress', 'in-progress'].includes((t.status ?? '').toLowerCase())).length,
      pending:    all.filter(t => ['pending', 'to-do', 'on hold'].includes((t.status ?? '').toLowerCase())).length,
      delayed:    all.filter(t => t.isDelayed).length,
    };

    this.statCards = [
      { label: 'Total',      value: this.stats.total,      icon: '⊞', color: '#3b82f6', bg: '#dbeafe', filter: 'all' },
      { label: 'Completed',  value: this.stats.completed,  icon: '✓', color: '#10b981', bg: '#d1fae5', filter: 'completed' },
      { label: 'In Progress',value: this.stats.inProgress, icon: '⟳', color: '#f59e0b', bg: '#fef3c7', filter: 'in-progress' },
      { label: 'Pending',    value: this.stats.pending,    icon: '○', color: '#6366f1', bg: '#eef2ff', filter: 'pending' },
      { label: 'Delayed',    value: this.stats.delayed,    icon: '⚠', color: '#ef4444', bg: '#fee2e2', filter: 'delayed' },
    ];
  }

  // ── Display Helpers ──────────────────────────────────────────
  isCompleted(task: Task): boolean {
    const s = (task.status ?? '').toLowerCase();
    return s === 'complete' || s === 'completed';
  }

  isOverdue(task: Task): boolean {
    return new Date(task.dueDate) < new Date() && !this.isCompleted(task);
  }

  normalizeStatus(status: string): string {
    switch ((status ?? '').toLowerCase()) {
      case 'complete':
      case 'completed':   return 'complete';
      case 'incomplete':
      case 'in progress':
      case 'in-progress': return 'incomplete';
      case 'on hold':     return 'on-hold';
      case 'to-do':       return 'to-do';
      default:            return 'default';
    }
  }

  getStatusLabel(status: string): string {
    switch (this.normalizeStatus(status)) {
      case 'complete':   return '✅ Complete';
      case 'incomplete': return '⏳ In Progress';
      case 'on-hold':    return '⏸ On Hold';
      case 'to-do':      return '📋 To-Do';
      default:           return status;
    }
  }

  getProgressLevel(pct: number = 0): string {
    if (pct >= 70) return 'high';
    if (pct >= 35) return 'mid';
    return 'low';
  }

  getDueInfo(task: Task): { text: string; urgency: string } | null {
    if (this.isCompleted(task)) return null;
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const due = new Date(task.dueDate);
    const diff = Math.ceil((due.getTime() - today.getTime()) / 86_400_000);

    if (diff < 0)  return { text: `${Math.abs(diff)}d overdue`, urgency: 'overdue' };
    if (diff === 0) return { text: 'Due today',                  urgency: 'today' };
    if (diff <= 3)  return { text: `${diff} days left`,          urgency: 'soon' };
    return null;
  }

  formatDate(dateStr?: string): string {
    if (!dateStr) return '—';
    return new Date(dateStr).toLocaleDateString('en-US', {
      month: 'short', day: 'numeric', year: 'numeric',
    });
  }

  // ── Edit Modal ───────────────────────────────────────────────
  openEdit(task: Task): void {
    this.editTask = task;
    this.editForm = {
      title:                  task.title ?? '',
      priority:               task.priority ?? 'Medium',
      status:                 task.status ?? 'Incomplete',
      percentage:             task.percentage ?? 0,
      dueDate:                task.dueDate ?? '',
      remark:                 task.remark ?? '',
      expectedCompletionDate: task.expectedCompletionDate ?? '',
      delayReason:            task.delayReason ?? '',
    };
  }

  closeEdit(): void {
    this.editTask = null;
    this.editForm = {};
  }

  saveEdit(): void {
    if (!this.editTask) return;
    if (this.editForm.percentage < 0 || this.editForm.percentage > 100) {
      this.showToast('Progress must be 0–100', 'error');
      return;
    }

    this.saving = true;
    const payload: any = {
      status:     this.editForm.status,
      percentage: Number(this.editForm.percentage),
    };

    if (this.isAdmin) {
      payload.title    = this.editForm.title;
      payload.priority = this.editForm.priority;
      payload.dueDate  = this.editForm.dueDate;
      payload.remark   = this.editForm.remark;
    }

    if (this.editForm.expectedCompletionDate) {
      payload.expectedCompletionDate = this.editForm.expectedCompletionDate;
    }
    if (this.editForm.delayReason?.trim()) {
      payload.delayReason = this.editForm.delayReason.trim();
      payload.isDelayed   = true;
    }

    this.http.put<Task>(`${this.API}/tasks/${this.editTask.id}`, payload, { headers: this.getHeaders() })
      .subscribe({
        next: updated => {
          this.tasks = this.tasks.map(t => t.id === updated.id ? updated : t);
          this.applyFilters();
          this.saving = false;
          this.closeEdit();
          this.showToast('Task updated successfully');
        },
        error: () => {
          this.saving = false;
          this.showToast('Failed to update task', 'error');
        }
      });
  }

  // ── Delete ───────────────────────────────────────────────────
  // deleteTask(task: Task): void {
  //   if (!confirm(`Delete "${task.title ?? 'Task #' + task.id}"?`)) return;
  //   this.http.delete(`${this.API}/tasks/${task.id}`, { headers: this.getHeaders() }).subscribe({
  //     next: () => {
  //       this.tasks = this.tasks.filter(t => t.id !== task.id);
  //       this.applyFilters();
  //       this.showToast('Task deleted');
  //     },
  //     error: () => this.showToast('Failed to delete task', 'error')
  //   });
  // }
  deleteTask(task: Task): void {
  if (!confirm(`Delete "${task.title ?? 'Task #' + task.id}"?`)) return;

  this.http
    .delete(`${this.API}/tasks/${task.id}`, {
      headers: this.getHeaders(),
      responseType: 'text'  // ← this one line fixes it
    })
    .subscribe({
      next: () => {
        this.tasks = this.tasks.filter(t => t.id !== task.id);
        this.applyFilters();
        this.showToast('Task deleted');
      },
      error: () => this.showToast('Failed to delete task', 'error')
    });
}

  // ── Toast ────────────────────────────────────────────────────
  showToast(message: string, type: 'success' | 'error' = 'success'): void {
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toast = { show: true, message, type };
    this.toastTimer = setTimeout(() => this.toast.show = false, 3200);
  }
}