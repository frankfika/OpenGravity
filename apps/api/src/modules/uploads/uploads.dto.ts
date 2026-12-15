/**
 * uploads.dto.ts — sign / complete 的请求 DTO
 */
import { IsString, IsIn, IsNumber, IsOptional, IsUUID, Min, MaxLength } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { UploadScope } from './uploads.config';

const uploadScopes: UploadScope[] = ['lesson-video', 'resource', 'course-thumbnail', 'degree-thumbnail', 'editor-image', 'hackathon-content-image', 'hackathon-banner', 'hackathon-portrait-banner', 'hackathon-judge-avatar', 'hackathon-sponsor-logo', 'hackathon-application-file', 'user-avatar'];

export class SignUploadDto {
  @ApiProperty({ enum: uploadScopes })
  @IsIn(uploadScopes)
  scope: UploadScope;

  @ApiProperty({ description: '原始文件名, 用于扩展名推断' })
  @IsString()
  @MaxLength(255)
  filename: string;

  @ApiProperty({ description: 'MIME type' })
  @IsString()
  @MaxLength(100)
  mimeType: string;

  @ApiProperty({ description: '文件字节数' })
  @IsNumber()
  @Min(1)
  size: number;

  @ApiPropertyOptional({ description: '目标 entity id (lesson / hackathon / user). 留空用于 "create 时上传" (resource), 由业务侧 setField' })
  @IsOptional()
  @IsUUID()
  refId?: string;
}

export class CompleteUploadDto {
  @ApiProperty()
  @IsString()
  @MaxLength(1024)
  key: string;

  @ApiProperty({ enum: uploadScopes })
  @IsIn(uploadScopes)
  scope: UploadScope;

  @ApiPropertyOptional({ description: '目标 entity id；报名附件使用 hackathonId' })
  @IsOptional()
  @IsUUID()
  refId?: string;

  @ApiPropertyOptional({ description: '原始文件名，仅作为附件显示元数据；MIME/大小以对象存储为准' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  filename?: string;
}
