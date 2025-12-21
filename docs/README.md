![Deploy](https://github.com/jadoondevs/gym-management-backend/actions/workflows/deploy.yml/badge.svg)

# 🏋️ Gym Management Backend API

A **production-ready backend system** for gym management built with **Supabase, PostgreSQL, and Edge Functions**, designed to handle members, billing, expenses, reminders, and secure role-based access at scale.

This project focuses on **real business logic**, **data security**, and **scalable architecture** — not just CRUD endpoints.

---

## 🚀 Key Features

### 👤 Member Management
- Create, update, and manage gym members
- Profile photo uploads using Supabase Storage
- Membership status tracking

### 💳 Fees & Billing
- Automated **monthly fee generation**
- Payment history tracking
- Outstanding dues calculation

### 📊 Financial Management
- Expense tracking
- Monthly profit/loss summaries
- Financial reporting APIs

### 🔔 Automated Reminders
- Automatic reminders for unpaid fees
- Edge Functions–based background automation
- Email/SMS-ready architecture

### 🔐 Authentication & Security
- Supabase Auth (JWT-based)
- Role-based access control (Admin / Staff)
- PostgreSQL **Row Level Security (RLS)** policies
- Secure storage access rules

### ⚙️ Scalable Architecture
- Supabase Edge Functions (serverless)
- PostgreSQL as the single source of truth
- Designed for multi-branch gym expansion

---

## 🧠 Tech Stack

| Layer | Technology |
|------|-----------|
| Backend | Supabase Edge Functions (Deno) |
| Database | PostgreSQL |
| Auth | Supabase Auth (JWT) |
| Storage | Supabase Storage |
| Automation | Edge Functions + Cron |
| Language | TypeScript / JavaScript |

---

## 🗂️ Project Architecture

```text
gym-management-backend/
│
├── supabase/
│   ├── functions/
│   │   ├── members/
│   │   ├── fees/
│   │   ├── expenses/
│   │   ├── reminders/
│   │   └── reports/
│   │
│   ├── migrations/
│   └── seed.sql
│
├── docs/
│   └── api-spec.md
│
└── README.md

```
## 🔑 Roles & Permissions

| Role   | Permissions |
|--------|-------------|
| Admin  | Full access (members, billing, reports, expenses) |
| Staff  | Limited member & payment access |
| Public | No direct access |

All access control is enforced using **PostgreSQL Row Level Security (RLS)** — not frontend trust.

---

## 🔌 API Overview (High Level)

| Endpoint | Purpose |
|---------|--------|
| `/members` | Member CRUD |
| `/fees/generate` | Monthly fee generation |
| `/payments` | Fee payments |
| `/expenses` | Expense tracking |
| `/reports/monthly` | Financial summaries |
| `/reminders/run` | Automated reminders |

📘 **Full API documentation** is provided via OpenAPI (see `/docs`).

---

### 📘 API Documentation (OpenAPI / Swagger)

This project includes a full **OpenAPI (Swagger) specification** for all endpoints.

- Spec file: `docs/openapi.yaml`
- Interactive Swagger UI supported
- JWT Bearer authentication required for protected routes

Use this documentation to explore request/response schemas and test endpoints without reading the source code.


## 🛠️ Setup & Installation

### Prerequisites
- Node.js or Deno  
- Supabase CLI  
- PostgreSQL (via Supabase)

### 1️⃣ Clone the Repository
```bash
git clone https://github.com/jadoondevs/gym-management-backend.git
cd gym-management-backend
```
### 2️⃣ Link Supabase Project
```
supabase login
supabase link --project-ref YOUR_PROJECT_ID
```
### 3️⃣ Apply Database Migrations
```
supabase db push
```

### 4️⃣ Deploy Edge Functions
```
supabase functions deploy
```

### 🧪 Testing Strategy (Planned)

- Unit tests for Edge Functions

- Authentication & RLS policy validation

- API contract testing

### 📈 Future Improvements

- Attendance check-in system

- Subscription tiers & plans

- Class scheduling & bookings

- Mobile app integration

- Web dashboard (Next.js)

### 🧾 Why This Project Matters

- Most gym systems fail due to:

- Weak data security

- No automation

- Fragile billing logic

This backend solves those issues with correct database modeling,
secure access control, and scalable serverless execution.

### 📜 License

MIT
