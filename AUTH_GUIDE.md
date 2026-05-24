# Supabase Authentication Guide

## Overview

The Faris LMS uses **Supabase Auth** for user authentication. Supabase Auth provides:
- ✅ Built-in email/password authentication
- ✅ Session management with JWT tokens
- ✅ Secure password hashing
- ✅ Email verification (optional)
- ✅ Automatic user tracking with `auth.uid()`

## How It Works

### 1. User Signs Up
```
User → Sign Up Form → Supabase Auth.users → users table (via trigger)
```

### 2. User Logs In
```
User → Login Form → Supabase JWT Token → Stored in browser → API calls authenticated
```

### 3. Protected Pages
```
User visits /dashboard → Check JWT Token → If valid, load page → If invalid, redirect to login
```

## Authentication Flow

### Sign Up Process
1. User fills email + password on `/auth/signup`
2. Frontend calls Supabase Auth: `supabase.auth.signUpWithPassword()`
3. Supabase creates user in `auth.users` table
4. Automatic trigger creates entry in `public.users` table
5. User is immediately logged in
6. Redirected to `/dashboard`

### Login Process
1. User fills email + password on `/auth/login`
2. Frontend calls: `supabase.auth.signInWithPassword()`
3. Supabase validates credentials
4. Returns JWT token
5. Token stored in browser session
6. User redirected to `/dashboard`

### Logout Process
1. User clicks logout button
2. Frontend calls: `supabase.auth.signOut()`
3. JWT token cleared from storage
4. Redirected to homepage

## Key Functions in Code

### lib/auth-context.tsx
```typescript
// Get current logged-in user
const { data: { user } } = await supabase.auth.getUser();

// Sign up
const { error } = await supabase.auth.signUpWithPassword({
  email: 'user@example.com',
  password: 'password123',
});

// Sign in
const { error } = await supabase.auth.signInWithPassword({
  email: 'user@example.com',
  password: 'password123',
});

// Sign out
await supabase.auth.signOut();

// Get auth state
const { data: { session } } = await supabase.auth.getSession();
```

## Row Level Security (RLS) Integration

All tables use RLS to enforce security. Example:

```sql
-- Students can only read their own enrollments
CREATE POLICY "Students can read own enrollments" ON public.enrollments
  FOR SELECT USING (auth.uid() = student_id);
```

When a student accesses their data:
1. Their JWT token is sent with the request
2. Supabase extracts `auth.uid()` from the token
3. RLS policy checks: `auth.uid() = student_id`
4. Only matching rows are returned

## Database User Management

### auth.users Table
- Managed by Supabase Auth
- Contains: id, email, password_hash, email_confirmed_at, etc.
- **You don't write to this table directly**

### public.users Table
- Extended user profile
- Contains: id (FK to auth.users), full_name, role, avatar_url, etc.
- Automatically created when user signs up (via trigger)
- You can update this with user preferences

### Creating the Trigger (Already in seed.sql)
```sql
CREATE OR REPLACE FUNCTION public.handle_new_user() 
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.users (id, email, full_name, role)
  VALUES (
    NEW.id,
    NEW.email,
    '',
    'student'
  );
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
```

## Testing Authentication Locally

### Test Sign Up
```bash
curl -X POST http://localhost:3000/api/auth/signup \
  -H "Content-Type: application/json" \
  -d '{"email":"test@example.com","password":"password123"}'
```

### Test Login
```bash
curl -X POST http://localhost:3000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"test@example.com","password":"password123"}'
```

### Check Current User
```bash
# In browser console
const { data } = await supabase.auth.getUser();
console.log(data.user);
```

## Security Best Practices

✅ **Implemented in this project:**
- Password never sent to our backend
- Supabase handles all password hashing
- JWT tokens expire automatically
- RLS policies prevent unauthorized data access
- Service role key kept secret (backend only)

⚠️ **Important Rules:**
1. Never commit `.env.local` with real keys
2. Never expose `SUPABASE_SERVICE_ROLE_KEY` to frontend
3. Always validate user ID matches `auth.uid()` in RLS policies
4. Use HTTPS in production
5. Rotate API keys periodically

## Common Tasks

### Make User an Admin
In Supabase SQL Editor:
```sql
UPDATE public.users 
SET role = 'admin' 
WHERE email = 'admin@example.com';
```

### Delete a User (Cascade)
In Supabase Auth dashboard → Users → Delete user
(This automatically cascades to public.users due to FK)

### Check Active Sessions
In Supabase SQL Editor:
```sql
SELECT id, email, last_sign_in_at 
FROM auth.users 
ORDER BY last_sign_in_at DESC;
```

### Require Email Verification
In Supabase dashboard → Authentication → Email settings:
- Enable "Confirm email"
- Users must verify email before login

## Frontend Usage Example

### Protected Page Component
```typescript
'use client';

import { useAuth } from '@/lib/auth-context';
import { useRouter } from 'next/navigation';

export default function DashboardPage() {
  const { user, isLoading } = useAuth();
  const router = useRouter();

  if (isLoading) return <div>Loading...</div>;
  if (!user) {
    router.push('/auth/login');
    return null;
  }

  return (
    <div>
      <h1>Welcome, {user.email}</h1>
      <p>You are authenticated!</p>
    </div>
  );
}
```

### Using Auth in Components
```typescript
'use client';

import { useAuth } from '@/lib/auth-context';

export function UserProfile() {
  const { user, logout } = useAuth();

  return (
    <div>
      <p>Email: {user?.email}</p>
      <button onClick={logout}>Logout</button>
    </div>
  );
}
```

## Backend Authentication

### Verify Token in Express
```typescript
import { createClient } from '@supabase/supabase-js';

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

app.post('/api/protected-endpoint', async (req, res) => {
  const token = req.headers.authorization?.split(' ')[1];

  if (!token) return res.status(401).json({ error: 'Unauthorized' });

  const { data: { user }, error } = await supabase.auth.getUser(token);

  if (error || !user) return res.status(401).json({ error: 'Invalid token' });

  // User is authenticated, use user.id
  res.json({ message: `Hello ${user.email}` });
});
```

## Troubleshooting

### "Error: Invalid API Key"
- Check `NEXT_PUBLIC_SUPABASE_URL` is correct
- Check `NEXT_PUBLIC_SUPABASE_ANON_KEY` is correct
- Keys shouldn't have extra spaces

### "Error: User already exists"
- User registered with that email before
- Reset password instead of signing up again

### "Session expired"
- JWT tokens expire after ~1 hour
- User needs to log in again
- This is normal and secure

### "CORS error on auth request"
- Ensure Supabase project is accessible
- Check firewall/VPN isn't blocking requests

## More Resources

- Supabase Docs: https://supabase.com/docs/guides/auth
- Supabase Auth API: https://supabase.com/docs/reference/javascript/auth-signup
- JWT Tokens: https://supabase.com/docs/guides/auth/jwt
