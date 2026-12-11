import { APIGatewayProxyEventV2, APIGatewayProxyResultV2 } from 'aws-lambda';
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { randomUUID } from 'crypto';
import { ok, error } from '../utils/response';

const s3 = new S3Client({ region: process.env.REGION || 'us-east-1' });
const BUCKET = process.env.PHOTOS_BUCKET!;

export const handler = async (event: APIGatewayProxyEventV2): Promise<APIGatewayProxyResultV2> => {
  try {
    const qs = event.queryStringParameters || {};
    const { filename, contentType = 'image/jpeg' } = qs;

    if (!filename) return error('filename es requerido', 400);

    const extension = filename.split('.').pop() || 'jpg';
    const photoKey = `photos/${randomUUID()}.${extension}`;

    const command = new PutObjectCommand({
      Bucket: BUCKET,
      Key: photoKey,
      ContentType: contentType,
    });

    const uploadUrl = await getSignedUrl(s3, command, { expiresIn: 300 }); // 5 minutos

    return ok({ uploadUrl, photoKey });
  } catch (err) {
    console.error('getPresignedUrl error:', err);
    return error('Error generando URL prefirmada', 500);
  }
};
