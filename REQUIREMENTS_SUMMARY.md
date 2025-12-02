# Interview Task Requirements Summary

## 📋 Project Overview
Develop a REST API to calculate employee salaries based on basic salary, allowances, tax slabs, deductions, PF contributions, and attendance. HR should be able to calculate the total salary payout for all employees within a selected month.

## 🧮 Salary Calculation Formulas

1. **Gross Salary** = Basic Salary + HRA + Allowances
2. **Tax Deduction** = Based on tax slabs (create your own slab)
3. **PF Deduction** = 12% of Basic Salary (fixed)
4. **Daily Wage** = Gross Salary / Working Days
5. **Full Day Salary** = Daily Wage
6. **Half Day Salary** (if working hours < 8 hours) = Daily Wage / 2
7. **Total Salary** = (Full Days × Full Day Salary) + (Half Days × Half Day Salary)
8. **Net Salary** = Total Salary - Tax - PF - Other Deductions

## 🔐 API Endpoints Specification

### A. Authentication APIs
- `POST /auth/login` - Role: `all users`
- `POST /auth/logout` - Role: `all users`

### B. Employee Management APIs
- `POST /employees` - Role: `HR/Admin`
- `GET /employees/:id` - Role: `HR/Admin` (Self-view for Employee)

### C. Attendance APIs
- `POST /attendance/mark` - Role: `Employee`

### D. Salary Calculation APIs
- `POST /salary/calculate` - Role: `HR/Admin`
- `GET /salary/:employeeId?month=YYYY-MM` - Role: `HR/Admin` (Self-view for Employee)

### E. Payroll Distribution APIs
- `POST /payroll/distribute` - Role: `HR/Admin`
- `GET /payroll/history?month=YYYY-MM` - Role: `HR/Admin` (Self-view for Employee)

## 🔧 Tech Stack Required
- Node.js (TypeScript) - *Using JavaScript in your implementation*
- Express.js ✅
- Prisma ORM / TypeORM / Sequelize - *Using Mongoose ✅*
- PostgreSQL / MySQL - *Using MongoDB ✅*
- JWT Authentication (HTTP-only cookies) ✅
- Redis for caching (optional)

## ⚠️ Key Features
- Half day salary calculation for employees working less than 8 hours per day
- Tax slab calculation (custom implementation)
- Month-based filtering for salary and payroll history

