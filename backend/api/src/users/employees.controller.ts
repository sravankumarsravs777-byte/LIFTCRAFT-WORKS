import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { UserRole, UserStatus } from '@lcw/shared';
import {
  IsArray,
  IsEmail,
  IsEnum,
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

  @IsEnum([UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.EMPLOYEE])
  roleName: UserRole.SUPER_ADMIN | UserRole.ADMIN | UserRole.EMPLOYEE;

  @IsString()
  department: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  extraPermissions?: string[];
}

class UpdateEmployeeDto {
  @IsOptional()
  @IsEnum([UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.EMPLOYEE])
  roleName?: UserRole.SUPER_ADMIN | UserRole.ADMIN | UserRole.EMPLOYEE;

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
