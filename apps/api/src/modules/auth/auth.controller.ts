import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { z } from 'zod';
import { AuthUser, CurrentUser, Internal, Public } from '../../common/auth';
import { ZodPipe } from '../../common/zod.pipe';
import { AuthService } from './auth.service';

// bcrypt only reads the first 72 bytes, so longer passwords would be silently truncated.
export const PasswordSchema = z
  .string()
  .min(8, 'Use at least 8 characters')
  .refine((p) => Buffer.byteLength(p) <= 72, 'Use at most 72 characters');
const RegisterSchema = z.object({
  email: z.string().email().max(254),
  password: PasswordSchema,
  name: z.string().trim().min(1).max(100).optional(),
  acceptTerms: z.literal(true, { errorMap: () => ({ message: 'Accept the terms and privacy policy to create an account' }) }),
});
const LoginSchema = z.object({ email: z.string().email(), password: z.string().min(1).max(200) });
const OAuthSchema = z.object({
  email: z.string().email(),
  emailVerified: z.boolean(),
  name: z.string().nullish(),
  image: z.string().nullish(),
  provider: z.string(),
  providerAccountId: z.string(),
});
const EmailSchema = z.object({ email: z.string().email().max(254) });
const TokenSchema = z.object({ token: z.string().min(20).max(100) });
const ResetSchema = TokenSchema.extend({ password: PasswordSchema });

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('register')
  register(@Body(new ZodPipe(RegisterSchema)) body: z.infer<typeof RegisterSchema>) {
    return this.auth.register(body.email, body.password, body.name);
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @HttpCode(200)
  @Post('login')
  login(@Body(new ZodPipe(LoginSchema)) body: z.infer<typeof LoginSchema>) {
    return this.auth.login(body.email, body.password);
  }

  @Internal()
  @HttpCode(200)
  @Post('oauth')
  oauth(@Body(new ZodPipe(OAuthSchema)) body: z.infer<typeof OAuthSchema>) {
    return this.auth.upsertOAuth(body);
  }

  @Public()
  @Throttle({ default: { limit: 5, ttl: 900_000 } })
  @HttpCode(200)
  @Post('forgot-password')
  forgot(@Body(new ZodPipe(EmailSchema)) body: z.infer<typeof EmailSchema>) {
    return this.auth.forgotPassword(body.email);
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 900_000 } })
  @HttpCode(200)
  @Post('reset-password')
  reset(@Body(new ZodPipe(ResetSchema)) body: z.infer<typeof ResetSchema>) {
    return this.auth.resetPassword(body.token, body.password);
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 900_000 } })
  @HttpCode(200)
  @Post('verify-email')
  verify(@Body(new ZodPipe(TokenSchema)) body: z.infer<typeof TokenSchema>) {
    return this.auth.verifyEmail(body.token);
  }

  @ApiBearerAuth()
  @Throttle({ default: { limit: 3, ttl: 900_000 } })
  @HttpCode(200)
  @Post('resend-verification')
  resend(@CurrentUser() user: AuthUser) {
    return this.auth.resendVerification(user.id);
  }

  @ApiBearerAuth()
  @Get('me')
  me(@CurrentUser() user: AuthUser) {
    return this.auth.me(user.id);
  }
}
