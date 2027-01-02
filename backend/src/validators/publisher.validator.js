import { PublisherVerificationStatus } from '@prisma/client';
import { z } from 'zod';

export const updatePublisherProfileSchema = {
  body: z.object({
    legal_name: z.string().min(3).optional(),
    entity_type: z.enum(['PT', 'CV', 'YAYASAN', 'LEMBAGA_PEMERINTAH', 'LAINNYA']).optional(),
    address: z.string().optional(),
    phone: z.string().optional(),
  }),
};

// Direktori penerbit (Super Admin): filter huruf awal, provinsi, atau kata kunci; limit dibatasi 100.
export const publisherDirectorySchema = {
  query: z.object({
    letter: z.string().trim().toUpperCase().regex(/^([A-Z]|#)$/, 'Huruf awal tidak valid').optional(),
    province: z.string().trim().max(60).optional(),
    search: z.string().trim().max(100).optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  }),
};

export const listPublishersSchema = {
  query: z.object({
    status: z.nativeEnum(PublisherVerificationStatus).optional(),
    search: z.string().trim().max(100).optional(),
    page: z.coerce.number().int().min(1).max(10000).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(10),
  }),
};
