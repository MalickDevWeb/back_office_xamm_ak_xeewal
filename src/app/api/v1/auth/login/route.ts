export const runtime = 'nodejs';
import { withLoginRateLimit } from '@/core/security/login-rate-limit';
import { NextRequest, NextResponse } from 'next/server';
import { authController } from '../../../../../features/auth/controllers/auth.controller';

async function handlePost(request: NextRequest) {
  const response = await authController.login(request);
  return response;
}

export const POST = withLoginRateLimit('auth', handlePost);
