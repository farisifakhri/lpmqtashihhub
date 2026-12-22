// Enkripsi identitas pengadu lama. Cadangkan database dan COMPLAINT_IDENTITY_KEY lebih dulu: tanpa kunci, identitas tidak dapat dibaca lagi.
import { prisma } from '../src/config/database.js';
import { encryptLegacyReporters } from '../src/services/complaint-identity.service.js';

try {
  console.log(`${await encryptLegacyReporters()} identitas pengadu dienkripsi.`);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
