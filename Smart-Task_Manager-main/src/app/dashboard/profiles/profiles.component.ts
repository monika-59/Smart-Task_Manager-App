import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpClient, HttpClientModule } from '@angular/common/http';

interface User {
  id: number;
  name: string;
  email: string;
  role: string;
  active: boolean;
}

@Component({
  selector: 'app-profiles',
  standalone: true,
  imports: [CommonModule, HttpClientModule],
  templateUrl: './profiles.component.html',
  styleUrl: './profiles.component.css'
})
export class ProfilesComponent implements OnInit {
  users: User[] = [];

  private palette = [
    '#1a7a4a', '#3b82f6', '#9333ea', '#f59e0b',
    '#db2777', '#0891b2', '#ea580c', '#7c3aed'
  ];

  constructor(private http: HttpClient) {}

  ngOnInit() { this.loadUsers(); }

  get activeCount(): number {
    return this.users.filter(u => u.active).length;
  }

  getAvatarColor(name: string): string {
    return this.palette[name.charCodeAt(0) % this.palette.length];
  }

  loadUsers() {
    this.http.get<User[]>('http://localhost:8080/api/users').subscribe({
      next: (data) => this.users = data,
      error: (err) => console.error('Failed to load users', err)
    });
  }

  toggleUser(user: User) {
    const updated = !user.active;
    this.http.put(`http://localhost:8080/api/admin/users/${user.id}/status`, { active: updated })
      .subscribe({
        next: () => user.active = updated,
        error: (err) => console.error('Failed to update user status', err)
      });
  }
}