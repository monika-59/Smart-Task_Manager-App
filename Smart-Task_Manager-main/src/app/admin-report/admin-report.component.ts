// admin-report.component.ts
import { Component, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterModule } from '@angular/router';
import { HttpClient, HttpClientModule, HttpHeaders } from '@angular/common/http';

// ── Types ────────────────────────────────────────────────────
interface UserReport {
  id: number;
  name: string;
  email: string;
  role: string;
  active: boolean;
  totalTasks: number;
  completedTasks: number;
  inProgressTasks: number;
  pendingTasks: number;
  delayedTasks: number;
}

interface Task {
  id: number;
  title?: string;
  priority: string;
  status: string;
  dueDate: string;
  percentage: number;
  remark?: string;
  taskReferenceId?: string;
  isDelayed?: boolean;
  expectedCompletionDate?: string;
  delayReason?: string;
  createdDate?: string;
  assignedTo?: { id: number; name: string } | null;
}

type DateFilter = 'current_month' | 'last_month' | 'last_3_months' | 'all';

interface CalState {
  year: number;
  month: number;
  monthName: string;
  days: number[];
  leadingBlanks: null[];
}

const MONTH_NAMES = ['January','February','March','April','May','June',
                     'July','August','September','October','November','December'];

// ── Component ────────────────────────────────────────────────
@Component({
  selector: 'app-admin-report',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, HttpClientModule],
  templateUrl: './admin-report.component.html',
  styleUrls: ['./admin-report.component.css']
})
export class AdminReportComponent implements OnInit, OnDestroy {

  private readonly API = 'http://172.16.1.62:8080/api';

  // Data
  reports: UserReport[] = [];
  filteredReports: UserReport[] = [];
  userTasks: Task[] = [];
  filteredTasks: Task[] = [];

  // Selected items
  selectedUser: UserReport | null = null;
  editTask: Task | null = null;

  // Panel/drawer visibility
  tasksOpen = false;
  editOpen  = false;

  // Filters
  dateFilter: DateFilter = 'current_month';
  taskDateFilter: DateFilter = 'current_month';

  // Loading states
  loading     = false;
  tasksLoading = false;
  saving       = false;

  // User info
  userName    = 'Admin';
  userInitial = 'A';

  // Edit form
  editForm: any = {};

  // Calendar visibility
  showDueDateCal = false;
  showExpCal     = false;

  // Calendar states
  dueCal: CalState = this.buildCalState(new Date());
  expCal: CalState = this.buildCalState(new Date());

  readonly weekDays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  readonly filterOptions = [
    { value: 'current_month' as DateFilter, label: 'This Month',  icon: '📅' },
    { value: 'last_month'    as DateFilter, label: 'Last Month',   icon: '⏮' },
    { value: 'last_3_months' as DateFilter, label: 'Last 3 Mo',   icon: '📊' },
    { value: 'all'           as DateFilter, label: 'All Time',     icon: '🌐' },
  ];

  readonly statusOptions = [
    { label: 'Complete',   value: 'Complete',   color: '#10b981' },
    { label: 'In Progress', value: 'Incomplete', color: '#f59e0b' },
    { label: 'On Hold',    value: 'On Hold',    color: '#ef4444' },
    { label: 'To-Do',      value: 'To-Do',      color: '#3b82f6' },
  ];

  readonly priorityOptions = [
    { label: 'Low',    value: 'Low',    icon: '🟢', color: '#10b981' },
    { label: 'Medium', value: 'Medium', icon: '🟡', color: '#f59e0b' },
    { label: 'High',   value: 'High',   icon: '🔴', color: '#ef4444' },
  ];

  // Toast
  toast = { show: false, message: '', type: 'success' };
  private toastTimer: any;

  constructor(private router: Router, private http: HttpClient) {}

  ngOnInit(): void {
    this.decodeToken();
    this.loadReports();
  }

  ngOnDestroy(): void {
    if (this.toastTimer) clearTimeout(this.toastTimer);
  }

  // ── Auth ─────────────────────────────────────────────────────
  private getHeaders(): HttpHeaders {
    const token = localStorage.getItem('token') ?? sessionStorage.getItem('token') ?? '';
    return new HttpHeaders({ Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' });
  }

  decodeToken(): void {
    const token = localStorage.getItem('token') ?? sessionStorage.getItem('token') ?? '';
    if (!token) return;
    try {
      const parts = token.split('.');
      if (parts.length !== 3) return;
      const pad = parts[1] + '='.repeat((4 - parts[1].length % 4) % 4);
      const payload = JSON.parse(atob(pad.replace(/-/g, '+').replace(/_/g, '/')));
      // Only admins should access this page
      if (payload?.role !== 'ADMIN') { this.router.navigate(['/dashboard']); return; }
      this.userName    = payload?.name ?? payload?.sub ?? 'Admin';
      this.userInitial = this.userName.charAt(0).toUpperCase();
    } catch { this.router.navigate(['/login']); }
  }

  logout(): void {
    localStorage.clear(); sessionStorage.clear();
    this.router.navigate(['/login']);
  }

  // ── Load Reports ─────────────────────────────────────────────
  loadReports(): void {
    this.loading = true;
    this.http.get<UserReport[]>(`${this.API}/admin/reports/users`, { headers: this.getHeaders() }).subscribe({
      next: data => {
        this.reports = data;
        this.applyDateFilter();
        this.loading = false;
      },
      error: () => {
        this.loading = false;
        this.showToast('Failed to load reports', 'error');
      }
    });
  }

  onDateFilterChange(): void { this.applyDateFilter(); }

  private applyDateFilter(): void {
    if (this.dateFilter === 'all') {
      this.filteredReports = [...this.reports];
      return;
    }
    // For user-level filtering the backend handles it; for now show all
    // (same logic as original: filter by task due dates, not by user creation)
    this.filteredReports = [...this.reports];
  }

  // ── Load User Tasks ──────────────────────────────────────────
  openUserTasks(user: UserReport): void {
    this.selectedUser = user;
    this.tasksOpen    = true;
    this.tasksLoading = true;
    this.taskDateFilter = 'current_month';

    this.http.get<Task[]>(`${this.API}/admin/reports/users/${user.id}/tasks`, { headers: this.getHeaders() })
      .subscribe({
        next: data => {
          this.userTasks = data;
          this.applyTaskDateFilter();
          this.tasksLoading = false;
        },
        error: () => {
          this.tasksLoading = false;
          this.showToast('Failed to load user tasks', 'error');
        }
      });
  }

  closeUserTasks(): void {
    this.tasksOpen    = false;
    this.selectedUser = null;
    this.userTasks    = [];
    this.filteredTasks = [];
    // also close edit if open
    this.editOpen  = false;
    this.editTask  = null;
  }

  applyTaskDateFilter(): void {
    if (this.taskDateFilter === 'all') {
      this.filteredTasks = [...this.userTasks];
      return;
    }

    const range = this.getDateRange(this.taskDateFilter);
    if (!range) { this.filteredTasks = [...this.userTasks]; return; }

    this.filteredTasks = this.userTasks.filter(t => {
      if (!t.dueDate) return false;
      const d = new Date(t.dueDate);
      return d >= range.start && d <= range.end;
    });
  }

  private getDateRange(filter: DateFilter): { start: Date; end: Date } | null {
    const now = new Date();
    const y = now.getFullYear(), m = now.getMonth();
    switch (filter) {
      case 'current_month':  return { start: new Date(y, m, 1),     end: new Date(y, m + 1, 0, 23, 59, 59) };
      case 'last_month':     return { start: new Date(y, m - 1, 1), end: new Date(y, m, 0, 23, 59, 59) };
      case 'last_3_months':  return { start: new Date(y, m - 2, 1), end: new Date(y, m + 1, 0, 23, 59, 59) };
      default: return null;
    }
  }

  // ── Edit Task ────────────────────────────────────────────────
  openEditTask(task: Task): void {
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
    // Init calendars to the task's dates
    const dueD = task.dueDate ? new Date(task.dueDate) : new Date();
    this.dueCal = this.buildCalState(dueD);
    const expD  = task.expectedCompletionDate ? new Date(task.expectedCompletionDate) : new Date();
    this.expCal = this.buildCalState(expD);

    this.showDueDateCal = false;
    this.showExpCal     = false;
    this.editOpen       = true;
  }

  closeEditTask(): void {
    this.editOpen       = false;
    this.editTask       = null;
    this.editForm       = {};
    this.showDueDateCal = false;
    this.showExpCal     = false;
  }

  saveEditTask(): void {
    if (!this.editTask) return;
    if (!this.editForm.title?.trim()) {
      this.showToast('Title is required', 'error'); return;
    }
    if (this.editForm.percentage < 0 || this.editForm.percentage > 100) {
      this.showToast('Progress must be 0–100', 'error'); return;
    }

    this.saving = true;
    const payload: any = {
      title:      this.editForm.title.trim(),
      priority:   this.editForm.priority,
      status:     this.editForm.status,
      percentage: Number(this.editForm.percentage),
      dueDate:    this.editForm.dueDate,
      remark:     this.editForm.remark?.trim(),
    };
    if (this.editForm.expectedCompletionDate) {
      payload.expectedCompletionDate = this.editForm.expectedCompletionDate;
    }
    if (this.editForm.delayReason?.trim()) {
      payload.delayReason = this.editForm.delayReason.trim();
      payload.isDelayed   = true;
    }

    this.http.put<Task>(`${this.API}/admin/reports/tasks/${this.editTask.id}`, payload, { headers: this.getHeaders() })
      .subscribe({
        next: updated => {
          // Update in-memory lists
          this.userTasks     = this.userTasks.map(t => t.id === updated.id ? updated : t);
          this.applyTaskDateFilter();
          // Reload global reports to refresh counts
          this.loadReports();
          this.saving = false;
          this.closeEditTask();
          this.showToast('Task updated successfully');
        },
        error: () => {
          this.saving = false;
          this.showToast('Failed to update task', 'error');
        }
      });
  }

  // ── Calendar Helpers ─────────────────────────────────────────
  private buildCalState(date: Date): CalState {
    const year  = date.getFullYear();
    const month = date.getMonth();
    const first = new Date(year, month, 1).getDay();
    const last  = new Date(year, month + 1, 0).getDate();
    return {
      year, month,
      monthName:    MONTH_NAMES[month],
      days:         Array.from({ length: last }, (_, i) => i + 1),
      leadingBlanks: Array(first).fill(null),
    };
  }

  prevMonth(which: 'due' | 'exp'): void {
    const cs = which === 'due' ? this.dueCal : this.expCal;
    const d  = new Date(cs.year, cs.month - 1, 1);
    if (which === 'due') this.dueCal = this.buildCalState(d);
    else                  this.expCal = this.buildCalState(d);
  }

  nextMonth(which: 'due' | 'exp'): void {
    const cs = which === 'due' ? this.dueCal : this.expCal;
    const d  = new Date(cs.year, cs.month + 1, 1);
    if (which === 'due') this.dueCal = this.buildCalState(d);
    else                  this.expCal = this.buildCalState(d);
  }

  selectDueDate(day: number): void {
    const d = new Date(this.dueCal.year, this.dueCal.month, day);
    this.editForm.dueDate = this.toDateStr(d);
    this.showDueDateCal   = false;
  }

  selectExpDate(day: number): void {
    const d = new Date(this.expCal.year, this.expCal.month, day);
    this.editForm.expectedCompletionDate = this.toDateStr(d);
    this.showExpCal = false;
  }

  isDueSelected(day: number): boolean {
    if (!this.editForm.dueDate) return false;
    return this.editForm.dueDate === this.toDateStr(new Date(this.dueCal.year, this.dueCal.month, day));
  }

  isExpSelected(day: number): boolean {
    if (!this.editForm.expectedCompletionDate) return false;
    return this.editForm.expectedCompletionDate === this.toDateStr(new Date(this.expCal.year, this.expCal.month, day));
  }

  isToday(year: number, month: number, day: number): boolean {
    const today = new Date();
    return today.getFullYear() === year && today.getMonth() === month && today.getDate() === day;
  }

  private toDateStr(d: Date): string {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${dd}`;
  }

  // ── Display Helpers ──────────────────────────────────────────
  getCompletionRate(user: UserReport): number {
    if (!user.totalTasks) return 0;
    return Math.round((user.completedTasks / user.totalTasks) * 100);
  }

  getProgressLevel(pct: number = 0): string {
    if (pct >= 70) return 'high';
    if (pct >= 35) return 'mid';
    return 'low';
  }

  normalizeStatus(status: string): string {
    switch ((status ?? '').toLowerCase()) {
      case 'complete':
      case 'completed':   return 'complete';
      case 'incomplete':
      case 'in progress': return 'incomplete';
      case 'on hold':     return 'on-hold';
      case 'to-do':       return 'to-do';
      default:            return 'to-do';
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

  formatDate(dateStr?: string): string {
    if (!dateStr) return '—';
    return new Date(dateStr).toLocaleDateString('en-US', {
      month: 'short', day: 'numeric', year: 'numeric',
    });
  }

  // ── Toast ────────────────────────────────────────────────────
  showToast(message: string, type: 'success' | 'error' = 'success'): void {
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toast = { show: true, message, type };
    this.toastTimer = setTimeout(() => this.toast.show = false, 3200);
  }
}