import {
  DeleteObjectCommand,
  DeleteObjectsCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { AppConfig } from '../config/config.service';
import { fileToken } from './file-token';
import { PrismaService } from './prisma.service';

/**
 * Private files: S3-compatible storage (AWS S3, Cloudflare R2, Backblaze B2) when keys are set, otherwise
 * the database, so a free deployment needs no storage account. Uploads are small and capped, which keeps
 * the database option reasonable until there are thousands of users.
 */
@Injectable()
export class StorageService {
  private readonly s3?: S3Client;
  private readonly bucket: string;

  constructor(
    private readonly config: AppConfig,
    private readonly prisma: PrismaService,
  ) {
    this.bucket = config.get('S3_BUCKET');
    if (!config.get('S3_ACCESS_KEY_ID')) return;
    this.s3 = new S3Client({
      region: config.get('S3_REGION'),
      endpoint: config.get('S3_ENDPOINT') || undefined,
      forcePathStyle: config.get('S3_FORCE_PATH_STYLE'),
      credentials: {
        accessKeyId: config.get('S3_ACCESS_KEY_ID'),
        secretAccessKey: config.get('S3_SECRET_ACCESS_KEY'),
      },
    });
  }

  buildKey(userId: string, folder: string, fileName: string): string {
    const safe = fileName.replace(/[^a-zA-Z0-9._-]/g, '_').slice(-120);
    return `users/${userId}/${folder}/${randomUUID()}-${safe}`;
  }

  async put(key: string, body: Buffer, contentType: string): Promise<void> {
    if (!this.s3) {
      await this.prisma.storedFile.create({ data: { key, contentType, data: body } });
      return;
    }
    await this.s3.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: body,
        ContentType: contentType,
        ServerSideEncryption: undefined,
      }),
    );
  }

  async getBuffer(key: string): Promise<Buffer> {
    if (!this.s3) return (await this.stored(key)).data;
    const res = await this.s3.send(new GetObjectCommand({ Bucket: this.bucket, Key: key }));
    const bytes = await res.Body!.transformToByteArray();
    return Buffer.from(bytes);
  }

  async signedDownloadUrl(key: string, fileName: string, expiresIn = 300): Promise<string> {
    if (!this.s3) return `${this.config.apiUrl}/api/v1/files/${fileToken(key, fileName, expiresIn, this.config.get('JWT_SECRET'))}`;
    return getSignedUrl(
      this.s3,
      new GetObjectCommand({
        Bucket: this.bucket,
        Key: key,
        ResponseContentDisposition: `attachment; filename="${fileName.replace(/"/g, '')}"`,
      }),
      { expiresIn },
    );
  }

  /** A file kept in the database. */
  async stored(key: string): Promise<{ data: Buffer; contentType: string }> {
    const file = await this.prisma.storedFile.findUnique({ where: { key } });
    if (!file) throw new NotFoundException('File not found');
    return { data: Buffer.from(file.data), contentType: file.contentType };
  }

  /** Removes every file belonging to a user. Throws on failure so account deletion never silently leaves files behind. */
  async deleteUserFiles(userId: string): Promise<number> {
    if (!this.s3) return (await this.prisma.storedFile.deleteMany({ where: { key: { startsWith: `users/${userId}/` } } })).count;
    let deleted = 0;
    for (;;) {
      const page = await this.s3.send(new ListObjectsV2Command({ Bucket: this.bucket, Prefix: `users/${userId}/` }));
      const keys = (page.Contents ?? []).flatMap((o) => (o.Key ? [{ Key: o.Key }] : []));
      if (!keys.length) return deleted;
      const res = await this.s3.send(new DeleteObjectsCommand({ Bucket: this.bucket, Delete: { Objects: keys, Quiet: true } }));
      if (res.Errors?.length) throw new Error(`Could not delete ${res.Errors.length} stored files`);
      deleted += keys.length;
    }
  }

  async delete(key: string): Promise<void> {
    if (!this.s3) {
      await this.prisma.storedFile.deleteMany({ where: { key } });
      return;
    }
    await this.s3.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
  }
}
