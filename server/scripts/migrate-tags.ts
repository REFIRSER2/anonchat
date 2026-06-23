/**
 * Migration script: Update old-format uniqueTags (#00000001) to new XXXX-XXXX format.
 *
 * Usage: cd server && npx tsx scripts/migrate-tags.ts
 */
import 'dotenv/config';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const TAG_LENGTH = 4;

async function generateUniqueTag(): Promise<string> {
  for (let attempt = 0; attempt < 20; attempt++) {
    let part1 = '';
    let part2 = '';
    for (let i = 0; i < TAG_LENGTH; i++) {
      part1 += CHARS[Math.floor(Math.random() * CHARS.length)];
      part2 += CHARS[Math.floor(Math.random() * CHARS.length)];
    }
    const tag = `${part1}-${part2}`;

    const existing = await prisma.user.findFirst({
      where: { uniqueTag: tag },
      select: { id: true },
    });

    if (!existing) return tag;
  }

  const ts = Date.now().toString(36).toUpperCase().slice(-8);
  return `${ts.slice(0, 4)}-${ts.slice(4)}`;
}

// Old format: 8 digits, optionally with leading zeros (e.g., "00000001")
const OLD_TAG_PATTERN = /^\d{8}$/;

async function main() {
  const usersWithOldTags = await prisma.user.findMany({
    where: {
      uniqueTag: { not: { contains: '-' } },
    },
    select: { id: true, uniqueTag: true, nickname: true },
  });

  const toMigrate = usersWithOldTags.filter((u) => OLD_TAG_PATTERN.test(u.uniqueTag));

  if (toMigrate.length === 0) {
    console.log('No users with old-format tags found. Nothing to migrate.');
    return;
  }

  console.log(`Found ${toMigrate.length} user(s) with old-format tags:`);
  for (const u of toMigrate) {
    console.log(`  - ${u.nickname} (${u.uniqueTag})`);
  }
  console.log('');

  let migrated = 0;
  for (const user of toMigrate) {
    const newTag = await generateUniqueTag();
    await prisma.user.update({
      where: { id: user.id },
      data: { uniqueTag: newTag },
    });
    console.log(`  ${user.nickname}: ${user.uniqueTag} -> ${newTag}`);
    migrated++;
  }

  console.log(`\nMigration complete: ${migrated} tag(s) updated.`);
}

main()
  .catch((err) => {
    console.error('Migration failed:', err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
