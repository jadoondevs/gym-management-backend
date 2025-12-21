# Gym Management Backend

A comprehensive backend system for managing gym operations built with Supabase Edge Functions.

> **Note**: This repository contains **serverless backend functions** deployed on Supabase Edge Functions. This is a backend-only solution designed to handle gym management operations.

## 📋 Overview

Gym Management Backend is a serverless API system that provides complete gym management functionality including member registration, fee tracking, expense management, automated reminders, and financial reporting. Built on Supabase Edge Functions, it offers a scalable and cost-effective solution for gym administrators.

## ✨ Features

- **Member Management**: Complete member profile management with photo uploads
- **Fee Tracking**: Automated monthly fee generation and payment tracking
- **Financial Management**: 
  - Expense tracking and categorization
  - Monthly profit calculations
  - Revenue and cost analysis
- **Automated Reminders**: Send payment reminders to members with pending fees
- **Photo Management**: Upload and manage member photos with cloud storage
- **Admin Authorization**: Role-based access control for secure operations
- **Fee Checker**: Verify member payment status and dues
- **CORS Support**: Cross-origin resource sharing for web applications
- **Real-time Updates**: Leverage Supabase's real-time capabilities

## 🛠️ Tech Stack

### Backend
- **Supabase**: Backend-as-a-Service platform
- **Supabase Edge Functions**: Serverless TypeScript functions (Deno runtime)
- **TypeScript**: Type-safe development
- **Deno**: Modern JavaScript/TypeScript runtime

### Database & Storage
- **PostgreSQL**: Relational database (via Supabase)
- **Supabase Storage**: File storage for member photos
- **Row Level Security**: Database-level security policies

## 📁 Project Structure

```
gym-management-backend/
├── supabase/
│   └── functions/
│       ├── expenses/              # Expense management
│       ├── fee_checker/           # Check member fee status
│       ├── generate_monthly_fees/ # Auto-generate monthly fees
│       ├── members/               # Member CRUD operations
│       ├── monthly-profit/        # Calculate monthly profits
│       ├── send-reminders/        # Send payment reminders
│       ├── update_fee/            # Update fee records
│       ├── upload-member-photos/  # Handle photo uploads
│       └── utils/                 # Shared utilities
├── .gitignore
└── README.md
```

## 🎯 Edge Functions

The backend includes the following serverless functions:

### 📊 **expenses**
Manage gym expenses and operational costs
- Create, read, update, and delete expense records
- Categorize expenses (equipment, utilities, salaries, etc.)
- Track expense dates and amounts
- Admin authorization required
- CORS enabled for web access

### 💰 **fee_checker**
Verify member fee payment status
- Check if a member has paid their monthly fee
- Get outstanding balance information
- View payment history
- Return due dates and pending amounts
- Admin authorization required

### 📅 **generate_monthly_fees**
Automatically generate monthly fee records
- Create fee entries for all active members
- Set due dates and amounts
- Handle recurring billing cycles
- Prevent duplicate fee generation
- Admin authorization required

### 👥 **members**
Complete member management system
- Register new gym members
- Update member information
- View member profiles
- Deactivate/activate memberships
- Store member contact details and personal info
- Admin authorization required
- CORS support enabled

### 📈 **monthly-profit**
Calculate and view monthly profit analytics
- Calculate total revenue from member fees
- Subtract total expenses
- Generate profit/loss reports
- View monthly financial trends
- Admin-only access
- CORS enabled for dashboard integration

### 📧 **send-reminders**
Automated payment reminder system
- Send reminders to members with overdue payments
- Email/SMS notification support
- Customizable reminder templates
- Track reminder history
- Scheduled execution capability
- Admin authorization required

### 💳 **update_fee**
Update member fee records
- Mark fees as paid/unpaid
- Update payment dates
- Adjust fee amounts
- Add payment notes
- Refactored authentication and authorization logic
- Admin authorization required

### 📸 **upload-member-photos**
Handle member photo uploads
- Upload profile pictures for members
- Integrate with Supabase Storage
- Image validation and processing
- Update member records with photo URLs
- Admin authorization required
- CORS support for web uploads

### 🔧 **utils**
Shared utility functions
- Authentication helpers
- Authorization middleware
- Database query helpers
- Error handling utilities
- Validation functions
- Common response formatters

## 🚀 Getting Started

### Prerequisites

- **Supabase Account**: Create an account at [supabase.com](https://supabase.com)
- **Supabase CLI**: Install the Supabase CLI
  ```bash
  npm install -g supabase
  ```
- **Deno**: Install Deno runtime (v1.37+)
- **Git**: Version control

### Installation

1. **Clone the repository**
   ```bash
   git clone https://github.com/jadoondevs/gym-management-backend.git
   cd gym-management-backend
   ```

2. **Link to your Supabase project**
   ```bash
   supabase link --project-ref your-project-ref
   ```

3. **Set up environment variables**
   Create a `.env` file or set them in Supabase Dashboard:
   ```
   SUPABASE_URL=your_supabase_url
   SUPABASE_ANON_KEY=your_anon_key
   SUPABASE_SERVICE_ROLE_KEY=your_service_role_key
   ```

4. **Deploy functions to Supabase**
   ```bash
   # Deploy all functions
   supabase functions deploy
   
   # Or deploy individual functions
   supabase functions deploy expenses
   supabase functions deploy members
   ```

5. **Set up database tables**
   Create the necessary tables in your Supabase project:
   - `members` - Store member information
   - `fees` - Track monthly fees
   - `expenses` - Record gym expenses
   - `reminders` - Log sent reminders

### Local Development

1. **Start Supabase locally**
   ```bash
   supabase start
   ```

2. **Serve functions locally**
   ```bash
   supabase functions serve
   ```

3. **Test functions**
   ```bash
   curl -i --location --request POST \
     'http://localhost:54321/functions/v1/members' \
     --header 'Authorization: Bearer YOUR_ANON_KEY' \
     --header 'Content-Type: application/json' \
     --data '{"name":"John Doe","email":"john@example.com"}'
   ```

## 📡 API Endpoints

All functions are accessible at:
```
https://YOUR_PROJECT_REF.supabase.co/functions/v1/{function_name}
```

### Member Management
- `POST /members` - Create new member
- `GET /members` - List all members
- `GET /members/:id` - Get member details
- `PATCH /members/:id` - Update member
- `DELETE /members/:id` - Delete member

### Fee Management
- `POST /generate_monthly_fees` - Generate fees for all members
- `GET /fee_checker/:memberId` - Check member fee status
- `PATCH /update_fee/:feeId` - Update fee record

### Financial Management
- `POST /expenses` - Create expense record
- `GET /expenses` - List all expenses
- `GET /monthly-profit` - Get monthly profit report

### Member Photos
- `POST /upload-member-photos` - Upload member photo

### Reminders
- `POST /send-reminders` - Send payment reminders

## 🔐 Authentication & Authorization

All functions implement admin authorization:

```typescript
// Example authorization check
const authHeader = req.headers.get('Authorization');
if (!authHeader) {
  return new Response('Unauthorized', { status: 401 });
}

// Verify admin role
const { data: { user } } = await supabaseClient.auth.getUser(token);
if (user.role !== 'admin') {
  return new Response('Forbidden', { status: 403 });
}
```

### Making Authenticated Requests

```bash
curl -i --location --request POST \
  'https://YOUR_PROJECT_REF.supabase.co/functions/v1/members' \
  --header 'Authorization: Bearer YOUR_ACCESS_TOKEN' \
  --header 'Content-Type: application/json' \
  --data '{"name":"Jane Smith"}'
```

## 🔒 Security Features

- **Row Level Security (RLS)**: Database-level access control
- **JWT Authentication**: Secure token-based auth
- **Admin Authorization**: Role-based function access
- **CORS Configuration**: Controlled cross-origin access
- **Input Validation**: Sanitize and validate all inputs
- **Secure Storage**: Protected file uploads
- **Rate Limiting**: Prevent API abuse
- **SQL Injection Prevention**: Parameterized queries
- **XSS Protection**: Input sanitization

## 🏭 Production Deployment

### Environment Variables
Ensure all sensitive data is stored in Supabase Secrets (not in code):

```bash
# Set secrets via Supabase CLI
supabase secrets set SMTP_HOST=your_smtp_host
supabase secrets set SMTP_PORT=587
supabase secrets set SMTP_USER=your_email
supabase secrets set SMTP_PASSWORD=your_password
supabase secrets set STORAGE_BUCKET=member-photos
```

### Database Setup

1. **Enable Row Level Security** on all tables
2. **Create necessary indexes** for performance:
```sql
CREATE INDEX idx_members_email ON members(email);
CREATE INDEX idx_fees_member_id ON fees(member_id);
CREATE INDEX idx_fees_month_year ON fees(month, year);
CREATE INDEX idx_expenses_date ON expenses(date);
```

3. **Set up database backups** in Supabase Dashboard
4. **Configure retention policies** for logs and old data

### Performance Optimization

- **Database Connection Pooling**: Configured via Supabase
- **Caching Strategy**: Implement Redis/Memcached for frequently accessed data
- **Query Optimization**: Use indexes and avoid N+1 queries
- **Function Warm-up**: Keep functions warm during business hours
- **CDN Integration**: Use Supabase CDN for static assets

### Monitoring & Logging

```typescript
// Add structured logging to all functions
console.log(JSON.stringify({
  level: 'info',
  function: 'members',
  action: 'create',
  timestamp: new Date().toISOString(),
  userId: user.id
}));
```

**Set up monitoring for:**
- Function execution times
- Error rates and types
- Database query performance
- API response times
- Storage usage
- Failed authentication attempts

**Recommended Tools:**
- Supabase Dashboard Analytics
- Sentry for error tracking
- LogRocket for session replay
- New Relic or Datadog for APM

### Error Handling

All functions implement comprehensive error handling:

```typescript
try {
  // Function logic
} catch (error) {
  console.error('Error details:', error);
  return new Response(
    JSON.stringify({ 
      error: 'Internal server error', 
      message: error.message 
    }),
    { 
      status: 500,
      headers: { 'Content-Type': 'application/json' }
    }
  );
}
```

### Rate Limiting

Implement rate limiting to prevent abuse:

```typescript
// Example rate limit: 100 requests per minute per user
const rateLimiter = new RateLimiter({
  tokensPerInterval: 100,
  interval: 60000 // 1 minute
});
```

### Backup Strategy

1. **Database Backups**: 
   - Daily automated backups (Supabase Pro)
   - Point-in-time recovery enabled
   - Test restore procedures monthly

2. **Storage Backups**:
   - Replicate member photos to secondary storage
   - Version control for critical files

3. **Code Backups**:
   - Git repository with proper branching
   - Tag releases for rollback capability

### Deployment Checklist

- [ ] All environment variables set in Supabase Secrets
- [ ] Row Level Security enabled on all tables
- [ ] Database indexes created
- [ ] CORS origins restricted to production domains
- [ ] Rate limiting configured
- [ ] Error monitoring set up (Sentry)
- [ ] Logging configured
- [ ] Database backups verified
- [ ] SSL/TLS certificates active
- [ ] Function timeouts configured
- [ ] Test all endpoints in staging
- [ ] Load testing completed
- [ ] Security audit performed
- [ ] Documentation updated
- [ ] Team trained on deployment process

## 🧪 Testing

Test your functions using:

```bash
# Using curl
curl -i --location --request POST \
  'http://localhost:54321/functions/v1/members' \
  --header 'Authorization: Bearer eyJ...' \
  --header 'Content-Type: application/json' \
  --data '{"test": "data"}'

# Using Postman
# Import the Supabase function URLs and test each endpoint
```

## 📊 Database Schema

### Members Table
```sql
CREATE TABLE members (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name TEXT NOT NULL,
  email TEXT UNIQUE,
  phone TEXT,
  photo_url TEXT,
  membership_type TEXT,
  status TEXT DEFAULT 'active',
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);
```

### Fees Table
```sql
CREATE TABLE fees (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  member_id UUID REFERENCES members(id),
  amount DECIMAL(10,2) NOT NULL,
  month TEXT NOT NULL,
  year INTEGER NOT NULL,
  due_date DATE,
  paid BOOLEAN DEFAULT FALSE,
  paid_date DATE,
  created_at TIMESTAMP DEFAULT NOW()
);
```

### Expenses Table
```sql
CREATE TABLE expenses (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  category TEXT NOT NULL,
  amount DECIMAL(10,2) NOT NULL,
  description TEXT,
  date DATE NOT NULL,
  created_at TIMESTAMP DEFAULT NOW()
);
```

## 📝 Development Timeline

- **Initial Commit**: 2 months ago - Core functionality established
- **Recent Updates**: 2 weeks ago - Major refactoring and feature additions
  - Refactored authentication and authorization logic
  - Implemented photo upload functionality
  - Added monthly profit view API
  - Enhanced CORS support across all functions

## 🤝 Contributing

Contributions are welcome! Please follow these steps:

1. Fork the repository
2. Create a feature branch (`git checkout -b feature/amazing-feature`)
3. Commit your changes (`git commit -m 'Add amazing feature'`)
4. Push to the branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

### Code Guidelines
- Write TypeScript with proper type definitions
- Follow Deno best practices
- Add error handling for all operations
- Test functions locally before deploying
- Document new functions and endpoints

## 📄 License

This project is open source and available under the [MIT License](LICENSE).

## 👤 Author

**jadoondevs**
- GitHub: [@jadoondevs](https://github.com/jadoondevs)

## 🙏 Acknowledgments

- Built with [Supabase](https://supabase.com) - The Open Source Firebase Alternative
- Powered by [Deno](https://deno.land) - A modern runtime for JavaScript and TypeScript
- Inspired by real-world gym management needs

## 📞 Support

If you encounter any issues or have questions:
- Open an issue on GitHub
- Check the [Supabase Documentation](https://supabase.com/docs)
- Review existing issues for solutions

## 🔮 Future Enhancements

- [ ] Attendance tracking system
- [ ] Workout plan management
- [ ] Push notifications for reminders
- [ ] Member mobile app integration
- [ ] Advanced analytics dashboard
- [ ] Automated report generation
- [ ] Multi-gym support
- [ ] Payment gateway integration
- [ ] QR code check-in system
- [ ] Staff management module
- [ ] Equipment maintenance tracker
- [ ] Class scheduling system

## 📊 Production Metrics

**Current Deployment Stats:**
- **Total Functions**: 8
- **Total Deployments**: 172+
- **Uptime**: Monitor via Supabase Dashboard
- **Average Response Time**: <200ms (target)
- **Active Since**: October 2025

### Function Deployment History
- `expenses`: 17 deployments
- `fee_checker`: 40 deployments  
- `generate_monthly_fees`: 23 deployments
- `members`: 28 deployments
- `monthly-profit`: 1 deployment (newest)
- `send-reminders`: 25 deployments
- `update_fee`: 18 deployments
- `upload-member-photos`: Active

## 🛡️ Compliance & Data Privacy

### GDPR Compliance
- User data encryption at rest and in transit
- Right to data access and deletion
- Data retention policies
- User consent management
- Privacy policy documentation

### Data Security
- PCI DSS considerations for payment data
- Regular security audits
- Penetration testing schedule
- Vulnerability scanning
- Security incident response plan

### Best Practices
```typescript
// Anonymize sensitive data in logs
const sanitizedData = {
  ...memberData,
  email: memberData.email.replace(/(.{2})(.*)(@.*)/, '$1***$3'),
  phone: memberData.phone.replace(/\d(?=\d{4})/g, '*')
};
```

## 🔄 CI/CD Pipeline

### Recommended Workflow

```yaml
# .github/workflows/deploy.yml
name: Deploy to Supabase

on:
  push:
    branches: [main]

jobs:
  deploy:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v3
      - name: Setup Supabase CLI
        uses: supabase/setup-cli@v1
      - name: Deploy functions
        run: |
          supabase functions deploy --project-ref ${{ secrets.PROJECT_REF }}
        env:
          SUPABASE_ACCESS_TOKEN: ${{ secrets.SUPABASE_ACCESS_TOKEN }}
```

### Staging Environment
- Maintain separate Supabase project for staging
- Test all changes before production deployment
- Use feature flags for gradual rollouts

## 📈 Scaling Considerations

### Current Architecture
- **Serverless**: Auto-scales with demand
- **Database**: PostgreSQL with connection pooling
- **Storage**: Distributed CDN for member photos

### When to Scale
Monitor these metrics:
- Function execution time > 3s consistently
- Database connections > 80% of limit
- Storage costs increasing rapidly
- Error rate > 1%

### Scaling Options
1. **Upgrade Supabase Plan**: More compute resources
2. **Database Optimization**: Query optimization, read replicas
3. **Caching Layer**: Implement Redis for hot data
4. **CDN**: Cloudflare for additional caching
5. **Load Balancing**: Distribute across multiple regions

## 🧪 Testing Strategy

### Unit Tests
```typescript
// Example test for fee checker
Deno.test("fee_checker returns correct status", async () => {
  const response = await checkFeeStatus("member-id-123");
  assertEquals(response.status, "paid");
});
```

### Integration Tests
- Test complete workflows (member registration → fee generation → payment)
- Test authentication flows
- Test file upload processes

### Load Testing
```bash
# Using Apache Bench
ab -n 1000 -c 10 https://your-project.supabase.co/functions/v1/members

# Using Artillery
artillery quick --count 100 --num 10 https://your-project.supabase.co/functions/v1/members
```

### Recommended Testing Tools
- **Deno.test**: Built-in testing framework
- **Supertest**: HTTP assertions
- **Artillery**: Load testing
- **k6**: Performance testing

## 📱 API Versioning

Plan for future API versions:
```
/functions/v1/members  (current)
/functions/v2/members  (future with breaking changes)
```

Maintain backward compatibility or provide migration guides.

## 🔐 API Key Management

**Never commit sensitive keys!**

```bash
# .env.example (commit this)
SUPABASE_URL=your_supabase_url
SUPABASE_ANON_KEY=your_anon_key

# .env (never commit this)
# Add actual values here
```

**Rotate keys regularly:**
- Quarterly rotation of API keys
- Immediate rotation if breach suspected
- Document key rotation procedures

## 📞 Incident Response Plan

### When Things Go Wrong

1. **Identify**: Use monitoring tools to detect issues
2. **Assess**: Determine severity and impact
3. **Respond**: 
   - Roll back if needed: `supabase functions deploy --version previous`
   - Fix and redeploy
   - Communicate with stakeholders
4. **Document**: Post-mortem analysis
5. **Prevent**: Update tests and monitoring

### Emergency Contacts
- Supabase Support: support@supabase.io
- On-call developer: [Your contact]
- Database admin: [Admin contact]

## 🚦 Status

**Backend Status**: ✅ Active Development

Last Major Update: 2 weeks ago
- Authentication refactoring complete
- Photo upload feature implemented
- Monthly profit analytics added
- CORS support enhanced

---

**Note**: This is a serverless backend solution using Supabase Edge Functions. Deploy these functions to your Supabase project and integrate with your frontend application.
