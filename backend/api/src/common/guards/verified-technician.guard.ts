import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { UserType, VerificationStatus } from '@lcw/shared';
import {
  AuthenticatedUser,
  REQUIRE_VERIFIED_TECH_KEY,
} from '../decorators/auth.decorators';

@Injectable()
export class VerifiedTechnicianGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<boolean>(
      REQUIRE_VERIFIED_TECH_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!required) {
      return true;
    }

    const request = context.switchToHttp().getRequest();
    const user = request.user as AuthenticatedUser | undefined;

    if (!user || user.userType !== UserType.TECHNICIAN || !user.technicianId) {
      throw new ForbiddenException('Technician account required');
    }

    if (
      user.verificationStatus !== VerificationStatus.VERIFIED ||
      !user.isTechnicianActive
    ) {
      throw new ForbiddenException(
        'Technician account is not verified and active. Unapproved technicians cannot access jobs.',
      );
    }

    return true;
  }
}
