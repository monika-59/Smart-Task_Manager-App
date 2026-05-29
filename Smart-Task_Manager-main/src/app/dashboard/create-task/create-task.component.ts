// create-task.component.ts
import { Component, OnInit, OnDestroy, HostListener } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterModule } from '@angular/router';
import { HttpClient, HttpClientModule, HttpHeaders } from '@angular/common/http';

interface User {
  id: number;
  name: string;
  email: string;
  role: string;
}

interface TaskForm {
  title: string;
  priority: string;
  dueDate: string;
  taskReferenceId: string;
  remark: string;
}

interface FormErrors {
  title?: string;
  priority?: string;
  dueDate?: string;
  taskReferenceId?: string;
}

@Component({
  selector: 'app-create-task',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, HttpClientModule],
  templateUrl: './create-task.component.html',
  styleUrls: ['./create-task.component.css']
})
export class CreateTaskComponent implements OnInit, OnDestroy {

  private readonly API = 'http://172.16.1.62:8080/api';

  task: TaskForm = {
    title: '',
    priority: '',
    dueDate: '',
    taskReferenceId: '',
    remark: '',
  };

  errors: FormErrors = {};

  users: User[] = [];
  loadingUsers = true;
  selectedUserId: number | null = null;
  showUserDrop = false;

  loading = false;
  todayStr = '';

  // ✅ Split clock parts — used by the beautiful timestamp card in the form
  clockTime = '';   // full "HH:MM:SS" for topbar badge
  clockDate = '';   // "Mon, 25 Feb 2026"
  clockHH   = '';   // hours   — for large display
  clockMM   = '';   // minutes
  clockSS   = '';   // seconds (styled dimmer)

  toast = { show: false, message: '', type: 'success' };

  private clockTimer: any;
  private toastTimer: any;

  constructor(private router: Router, private http: HttpClient) {}

  ngOnInit(): void {
    this.todayStr = new Date().toISOString().split('T')[0];
    this.startClock();
    this.fetchUsers();
  }

  ngOnDestroy(): void {
    if (this.clockTimer) clearInterval(this.clockTimer);
    if (this.toastTimer) clearTimeout(this.toastTimer);
  }

  @HostListener('document:click', ['$event'])
  onDocClick(e: MouseEvent): void {
    if (!(e.target as HTMLElement).closest('.us-wrap')) {
      this.showUserDrop = false;
    }
  }

  // ✅ Live clock — sets all display properties every second
  private startClock(): void {
    const update = () => {
      const now = new Date();
      const pad = (n: number) => String(n).padStart(2, '0');

      this.clockHH   = pad(now.getHours());
      this.clockMM   = pad(now.getMinutes());
      this.clockSS   = pad(now.getSeconds());
      this.clockTime = `${this.clockHH}:${this.clockMM}:${this.clockSS}`;
      this.clockDate = now.toLocaleDateString('en-US', {
        weekday: 'short',
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      });
    };

    update(); // show immediately — no blank flash on load
    this.clockTimer = setInterval(update, 1000);
  }

  private getHeaders(): HttpHeaders {
    const token = localStorage.getItem('token') ?? sessionStorage.getItem('token') ?? '';
    return new HttpHeaders({ Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' });
  }

  fetchUsers(): void {
    this.http.get<User[]>(`${this.API}/users`, { headers: this.getHeaders() }).subscribe({
      next: data  => { this.users = data; this.loadingUsers = false; },
      error: ()   => { this.loadingUsers = false; this.showToast('Could not load users list', 'error'); },
    });
  }

  selectUser(id: number | null): void {
    this.selectedUserId = id;
    this.showUserDrop   = false;
  }

  getSelectedUser(): User | null {
    return this.selectedUserId === null
      ? null
      : this.users.find(u => u.id === this.selectedUserId) ?? null;
  }

  setPriority(p: string): void {
    this.task.priority = p;
    this.clearErr('priority');
  }

  clearErr(field: keyof FormErrors): void { delete this.errors[field]; }

  private validate(): boolean {
    const e: FormErrors = {};

    if (!this.task.title.trim())
      e.title = 'Task description is required';
    else if (this.task.title.trim().length < 5)
      e.title = 'Must be at least 5 characters';

    if (!this.task.dueDate)
      e.dueDate = 'Target completion date is required';
    else if (this.task.dueDate < this.todayStr)
      e.dueDate = 'Date cannot be in the past';

    if (!this.task.priority)
      e.priority = 'Please select a priority level';

    if (!this.task.taskReferenceId.trim())
      e.taskReferenceId = 'Reference ID is required';
    else if (!/^[a-zA-Z0-9\-_]+$/.test(this.task.taskReferenceId.trim()))
      e.taskReferenceId = 'Only letters, numbers and dashes';

    this.errors = e;
    return Object.keys(e).length === 0;
  }

  handleSubmit(): void {
    if (!this.validate()) { this.showToast('Please fix the errors above', 'error'); return; }

    this.loading = true;

    // ✅ createdDate NOT sent — backend sets LocalDateTime.now() on save
    const payload: any = {
      title:           this.task.title.trim(),
      priority:        this.task.priority,
      status:          'To-Do',
      dueDate:         this.task.dueDate,
      percentage:      0,
      remark:          this.task.remark.trim(),
      taskReferenceId: this.task.taskReferenceId.trim(),
    };

    if (this.selectedUserId !== null) {
      payload.assignedTo = { id: this.selectedUserId };
    }

    this.http.post(`${this.API}/tasks`, payload, { headers: this.getHeaders() }).subscribe({
      next: () => {
        this.loading = false;
        this.showToast('Task created successfully!');
        setTimeout(() => this.router.navigate(['/dashboard']), 1400);
      },
      error: err => {
        this.loading = false;
        const msg = err?.error?.message ?? err?.error ?? 'Failed to create task';
        this.showToast(typeof msg === 'string' ? msg : 'Failed to create task', 'error');
      },
    });
  }

  goBack(): void { this.router.navigate(['/dashboard']); }

  formatDateDisplay(dateStr: string): string {
    if (!dateStr) return '';
    return new Date(dateStr).toLocaleDateString('en-US', {
      weekday: 'short', month: 'short', day: 'numeric', year: 'numeric',
    });
  }

  showToast(message: string, type: 'success' | 'error' = 'success'): void {
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toast = { show: true, message, type };
    this.toastTimer = setTimeout(() => (this.toast.show = false), 3200);
  }
}