import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const categories = [
  { code: 'LAYANAN_TASHIH_ONLINE', name: 'Layanan Tashih Online' },
  { code: 'MUSHAF_STANDAR_INDONESIA', name: 'Mushaf Standar Indonesia' },
  { code: 'REGULASI', name: 'Regulasi' },
];

async function main() {
  for (const category of categories) {
    await prisma.landingPageFaqCategory.upsert({
      where: { code: category.code },
      update: {},
      create: category,
    });
  }
  console.log(`Kategori FAQ bawaan tersedia: ${categories.map(({ name }) => name).join(', ')}.`);
}

main()
  .catch((error) => {
    console.error('Kategori FAQ bawaan tidak dapat disiapkan:', error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
