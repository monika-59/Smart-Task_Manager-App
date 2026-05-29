import { Component, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterModule } from '@angular/router';
import { HttpClient, HttpHeaders } from '@angular/common/http';

interface DashboardStats {
  totalTasks: number;
  completedTasks: number;
  incompleteTasks: number;
  onHoldTasks: number;
  delayedTasks: number;
  dueTodayTasks: number;
  upcomingTasks: number;
  highPriorityTasks: number;
  mediumPriorityTasks: number;
  lowPriorityTasks: number;
  averageProgress: number;
  completionRate: number;
}

interface UserInfo {
  id: number;
  name: string;
  email: string;
  role: string;
}

interface Task {
  id: number;
  title: string;
  description: string;
  status: string;
  priority: string;
  dueDate: string;
  percentage: number;
  isDelayed?: boolean;
  delayReason?: string;
  expectedCompletionDate?: string;
  assignedTo?: { id: number; name: string };
  createdBy?: { id: number; name: string };
}

@Component({
  selector: 'app-user-dashboard',
  standalone: true,
  imports: [CommonModule, RouterModule, FormsModule],
  templateUrl: './user-dashboard.component.html',
  styleUrls: ['./user-dashboard.component.css'],
})
export class UserDashboardComponent implements OnInit, OnDestroy {
  private readonly API_BASE = 'http://172.16.1.62:8080';

  stats: DashboardStats | null = null;
  userInfo: UserInfo | null = null;
  recentTasks: Task[] = [];
  loading = true;
  error = '';
  private refreshInterval: any;

  // ── Delay Modal ──────────────────────────────────────
  showDelayModal = false;
  selectedTask: Task | null = null;
  delayForm = { delayReason: '', expectedCompletionDate: '' };
  savingDelay = false;
  delayFormError = '';
  delayFormSuccess = '';
  todayStr = new Date().toISOString().split('T')[0];

  constructor(private http: HttpClient, private router: Router) {}

  ngOnInit(): void {
    this.loadDashboardData();
    // Auto-refresh every 60 seconds
    this.refreshInterval = setInterval(() => this.loadDashboardData(), 60000);
  }

  ngOnDestroy(): void {
    if (this.refreshInterval) clearInterval(this.refreshInterval);
  }

  private getAuthHeaders(): HttpHeaders {
    const token = localStorage.getItem('token') || '';
    return new HttpHeaders({ Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' });
  }

  loadDashboardData(): void {
    this.loading = true;
    this.error = '';
    const headers = this.getAuthHeaders();

    this.http
      .get<{ user: UserInfo; statistics: DashboardStats }>(`${this.API_BASE}/api/user/dashboard/stats`, { headers })
      .subscribe({
        next: (data) => {
          this.stats = data.statistics;
          this.userInfo = data.user;
          this.loading = false;
        },
        error: (err) => {
          if (err.status === 401) this.router.navigate(['/login']);
          this.error = 'Failed to load dashboard stats.';
          this.loading = false;
        },
      });

    this.http
      .get<{ tasks: Task[]; count: number }>(`${this.API_BASE}/api/user/dashboard/recent-tasks?limit=5`, { headers })
      .subscribe({
        next: (data) => {
          this.recentTasks = data.tasks || [];
          this.checkForUnreportedDelays();
        },
        error: () => {},
      });
  }

  // ── Delay Detection ──────────────────────────────────
  private checkForUnreportedDelays(): void {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const unreported = this.recentTasks.find((t) => {
      if (!t.dueDate) return false;
      const due = new Date(t.dueDate);
      due.setHours(0, 0, 0, 0);
      const isOverdue = due < today;
      const notComplete = t.status?.toLowerCase() !== 'complete' && t.status?.toLowerCase() !== 'completed';
      return isOverdue && notComplete && !t.delayReason;
    });
    if (unreported) this.openDelayModal(unreported);
  }

  isTaskOverdue(task: Task): boolean {
    if (!task.dueDate) return false;
    const due = new Date(task.dueDate);
    due.setHours(0, 0, 0, 0);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const notComplete = task.status?.toLowerCase() !== 'complete' && task.status?.toLowerCase() !== 'completed';
    return due < today && notComplete;
  }

  // ── Modal Open / Close ───────────────────────────────
  openDelayModal(task: Task): void {
    this.selectedTask = task;
    this.delayForm.delayReason = task.delayReason || '';
    this.delayForm.expectedCompletionDate = task.expectedCompletionDate || '';
    this.delayFormError = '';
    this.delayFormSuccess = '';
    this.showDelayModal = true;
  }

  closeDelayModal(): void {
    this.showDelayModal = false;
    this.selectedTask = null;
    this.delayForm = { delayReason: '', expectedCompletionDate: '' };
    this.delayFormError = '';
    this.delayFormSuccess = '';
  }

  // ── Submit Delay Report ──────────────────────────────
  submitDelayReport(): void {
    if (!this.delayForm.delayReason.trim()) {
      this.delayFormError = 'Please enter a reason for the delay.';
      return;
    }
    if (!this.delayForm.expectedCompletionDate) {
      this.delayFormError = 'Please select an expected completion date.';
      return;
    }
    this.savingDelay = true;
    this.delayFormError = '';

    const payload = {
      isDelayed: true,
      delayReason: this.delayForm.delayReason.trim(),
      expectedCompletionDate: this.delayForm.expectedCompletionDate,
    };

    this.http.put(`${this.API_BASE}/api/tasks/${this.selectedTask!.id}`, payload, { headers: this.getAuthHeaders() })
      .subscribe({
        next: () => {
          this.savingDelay = false;
          this.delayFormSuccess = '✅ Delay report submitted successfully!';
          const idx = this.recentTasks.findIndex((t) => t.id === this.selectedTask!.id);
          if (idx !== -1) {
            this.recentTasks[idx].isDelayed = true;
            this.recentTasks[idx].delayReason = this.delayForm.delayReason;
            this.recentTasks[idx].expectedCompletionDate = this.delayForm.expectedCompletionDate;
          }
          setTimeout(() => this.closeDelayModal(), 1500);
        },
        error: () => {
          this.savingDelay = false;
          this.delayFormError = 'Failed to submit. Please try again.';
        },
      });
  }

  getCompletionColor(rate: number): string {
    if (rate >= 75) return '#10b981';
    if (rate >= 50) return '#3b82f6';
    if (rate >= 25) return '#f59e0b';
    return '#ef4444';
  }

  getPriorityColor(priority: string): string {
    switch (priority?.toLowerCase()) {
      case 'high': return '#ef4444';
      case 'medium': return '#f59e0b';
      case 'low': return '#10b981';
      default: return '#6b7280';
    }
  }

  getStatusColor(status: string): string {
    switch (status?.toLowerCase()) {
      case 'complete':
      case 'completed': return '#10b981';
      case 'incomplete': return '#f59e0b';
      case 'on hold': return '#6b7280';
      default: return '#3b82f6';
    }
  }

  getStatusBgColor(status: string): string {
    return this.getStatusColor(status) + '20';
  }

  getProgressMotivation(progress: number): string {
    if (progress >= 75) return '🎯 Excellent progress!';
    if (progress >= 50) return '⚡ Good work!';
    if (progress >= 25) return '🚀 Keep going!';
    return "📌 Let's get started!";
  }

  formatDate(dateString: string): string {
    if (!dateString) return '';
    const date = new Date(dateString);
    const today = new Date();
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);

    if (date.toDateString() === today.toDateString()) return 'Today';
    if (date.toDateString() === tomorrow.toDateString()) return 'Tomorrow';
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  }

  getPriorityWidth(count: number): string {
    if (!this.stats?.totalTasks) return '0%';
    return `${(count / this.stats.totalTasks) * 100}%`;
  }

  navigateToDashboard(): void {
    this.router.navigate(['/dashboard']);
  }

  handleTaskClick(task: Task): void {
    if (this.isTaskOverdue(task)) {
      this.openDelayModal(task);
    } else {
      this.router.navigate(['/dashboard']);
    }
  }
}