import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  AttendanceStatus,
  LeaveStatus,
  UserRole,
  UserStatus,
  UserType,
} from '@lcw/shared';
import {
  IsArray,
  IsDateString,
  IsEmail,
  IsEnum,
  IsIn,
  IsMongoId,
  IsOptional,
  IsString,
  MinLength,
} from 'class-validator';
import {
  AuthenticatedUser,
  CurrentUser,
  RequirePermissions,
} from '../common/decorators/auth.decorators';
import { PaginationQueryDto } from '../common/dto/pagination.dto';
import { UsersService } from './users.service';

const ASSIGNABLE_CRM_ROLES = [
  UserRole.SUPER_ADMIN,
  UserRole.ADMIN,
  UserRole.MANAGER,
  UserRole.WEBSITE_MANAGER,
  UserRole.CONTENT_EDITOR,
  UserRole.MARKETING_MANAGER,
  UserRole.PROJECT_MANAGER,
  UserRole.EMPLOYEE,
] as const;

type AssignableCrmRole = (typeof ASSIGNABLE_CRM_ROLES)[number];

class CreateEmployeeDto {
  @IsString()
  @MinLength(2)
  fullName: string;

  @IsString()
  mobile: string;

  @IsOptional()
  @IsEmail()
  email?: string;

  @IsString()
  @MinLength(8)
  password: string;

  @IsEnum(ASSIGNABLE_CRM_ROLES)
  roleName: AssignableCrmRole;

  @IsString()
  department: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  extraPermissions?: string[];
}

class UpdateEmployeeDto {
  @IsOptional()
  @IsEnum(ASSIGNABLE_CRM_ROLES)
  roleName?: AssignableCrmRole;

  @IsOptional()
  @IsString()
  department?: string;

  @IsOptional()
  @IsEnum(UserStatus)
  status?: UserStatus;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  extraPermissions?: string[];
}

class MarkAttendanceDto {
  @IsMongoId()
  userId: string;

  @IsString()
  date: string;

  @IsEnum(AttendanceStatus)
  status: AttendanceStatus;

  @IsOptional()
  @IsString()
  checkInNote?: string;
}

class RequestLeaveDto {
  @IsDateString()
  startDate: string;

  @IsDateString()
  endDate: string;

  @IsString()
  @MinLength(3)
  reason: string;
}

class DecideLeaveDto {
  @IsIn([LeaveStatus.APPROVED, LeaveStatus.REJECTED])
  status: LeaveStatus.APPROVED | LeaveStatus.REJECTED;

  @IsOptional()
  @IsString()
  reviewNote?: string;
}

@ApiTags('Employees & RBAC')
@ApiBearerAuth()
@Controller()
export class EmployeesController {
  constructor(private readonly usersService: UsersService) {}

  @Get('roles')
  @RequirePermissions('employees.read')
  listRoles() {
    return this.usersService.listRoles();
  }

  @Get('permissions')
  @RequirePermissions('employees.read')
  listPermissions() {
    return this.usersService.listPermissions();
  }

  @Get('employees')
  @RequirePermissions('employees.read')
  listEmployees(@Query() query: PaginationQueryDto) {
    return this.usersService.listEmployees(query);
  }

  @Get('employees/attendance')
  @RequirePermissions('employees.read')
  listAttendance(
    @Query('date') date?: string,
    @Query('userId') userId?: string,
  ) {
    return this.usersService.listAttendance({ date, userId });
  }

  @Post('employees/attendance')
  @RequirePermissions('employees.write')
  markAttendance(
    @Body() dto: MarkAttendanceDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.usersService.markAttendance(dto, user.userId, user.role);
  }

  @Get('employees/leaves')
  @RequirePermissions('employees.read')
  listLeaves(@Query('status') status?: LeaveStatus) {
    return this.usersService.listLeaves(status);
  }

  @Post('employees/leaves')
  requestLeave(
    @Body() dto: RequestLeaveDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    if (user.userType === UserType.TECHNICIAN) {
      throw new ForbiddenException(
        'Technicians cannot submit CRM employee leave requests',
      );
    }
    return this.usersService.requestLeave(dto, user.userId);
  }

  @Patch('employees/leaves/:id/decision')
  @RequirePermissions('employees.write')
  decideLeave(
    @Param('id') id: string,
    @Body() dto: DecideLeaveDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.usersService.decideLeave(id, dto, user.userId, user.role);
  }

  @Post('employees')
  @RequirePermissions('employees.write')
  createEmployee(
    @Body() dto: CreateEmployeeDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.usersService.createEmployee(dto, user.userId, user.role);
  }

  @Patch('employees/:id/permissions')
  @RequirePermissions('employees.write')
  updateEmployee(
    @Param('id') id: string,
    @Body() dto: UpdateEmployeeDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.usersService.updateEmployeePermissions(
      id,
      dto,
      user.userId,
      user.role,
    );
  }
}
