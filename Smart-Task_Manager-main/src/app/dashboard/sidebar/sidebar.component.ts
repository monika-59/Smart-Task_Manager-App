import { CommonModule } from '@angular/common';
import { Component, OnInit } from '@angular/core';
import { Router, RouterModule } from '@angular/router';

@Component({
  selector: 'app-sidebar',
  standalone: true,
  imports: [CommonModule, RouterModule],
  templateUrl: './sidebar.component.html',
  styleUrl: './sidebar.component.css'
})
export class SidebarComponent implements OnInit {
  isCollapsed = false;
  isAdmin = false;
  userName = 'User';

  constructor(private router: Router) {}

  ngOnInit(): void {
    this.loadUserInfo();
  }

  private loadUserInfo(): void {
    try {
      const token = localStorage.getItem('token');
      if (!token) return;

      const payload = JSON.parse(atob(token.split('.')[1]));

      this.isAdmin = payload.role === 'ADMIN';
      this.userName =
        payload.name ||
        payload.username ||
        payload.email?.split('@')[0] ||
        payload.sub ||
        'User';
    } catch (error) {
      console.error('Sidebar: failed to decode token', error);
      this.isAdmin = false;
      this.userName = 'User';
    }
  }

  toggleSidebar(): void {
    this.isCollapsed = !this.isCollapsed;
  }

  logout(): void {
    if (confirm('Are you sure you want to logout?')) {
      localStorage.removeItem('token');
      localStorage.removeItem('userRole');
      this.router.navigate(['/login']);
    }
  }
}