import { Controller, Get, NotFoundException, Param, Res } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { Response } from 'express';
import { Public } from '../common/auth';
import { AppConfig } from '../config/config.service';
import { readFileToken } from './file-token';
import { StorageService } from './storage.service';

/** Downloads for files kept in the database. The signed link is the permission, as with S3. */
@ApiExcludeController()
@Controller('files')
export class FilesController {
  constructor(
    private readonly storage: StorageService,
    private readonly config: AppConfig,
  ) {}

  @Public()
  @Get(':token')
  async download(@Param('token') token: string, @Res() res: Response) {
    const link = readFileToken(token, this.config.get('JWT_SECRET'));
    if (!link) throw new NotFoundException('This download link has expired');
    const file = await this.storage.stored(link.key);
    res.attachment(link.name);
    res.setHeader('Content-Type', file.contentType);
    res.setHeader('Cache-Control', 'private, no-store');
    res.send(file.data);
  }
}
