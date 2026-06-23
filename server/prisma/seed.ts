import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  // ─── Room Level Configs ───────────────────────────────
  const levelConfigs = [
    { level: 1, requiredXp: 0, maxUploadBytes: BigInt(100 * 1024 * 1024), maxMembers: 500, description: '기본' },
    { level: 2, requiredXp: 100, maxUploadBytes: BigInt(150 * 1024 * 1024), maxMembers: 600, description: '활성화' },
    { level: 3, requiredXp: 300, maxUploadBytes: BigInt(200 * 1024 * 1024), maxMembers: 750, description: '성장' },
    { level: 4, requiredXp: 600, maxUploadBytes: BigInt(300 * 1024 * 1024), maxMembers: 1000, description: '번성' },
    { level: 5, requiredXp: 1000, maxUploadBytes: BigInt(500 * 1024 * 1024), maxMembers: 2000, description: '최고' },
  ];

  for (const config of levelConfigs) {
    await prisma.roomLevelConfig.upsert({
      where: { level: config.level },
      update: {
        requiredXp: config.requiredXp,
        maxUploadBytes: config.maxUploadBytes,
        maxMembers: config.maxMembers,
        description: config.description,
      },
      create: config,
    });
  }
  console.log(`Seeded ${levelConfigs.length} room level configs`);

  // ─── Activity XP Configs ──────────────────────────────
  const activityConfigs = [
    { activityType: 'attendance', xpAmount: 10, cooldownSec: 86400, dailyLimit: 1 },
    { activityType: 'message', xpAmount: 1, cooldownSec: 10, dailyLimit: 50 },
    { activityType: 'media_upload', xpAmount: 5, cooldownSec: 60, dailyLimit: 20 },
    { activityType: 'invite_member', xpAmount: 20, cooldownSec: null, dailyLimit: 5 },
  ];

  for (const config of activityConfigs) {
    await prisma.activityXpConfig.upsert({
      where: { activityType: config.activityType },
      update: {
        xpAmount: config.xpAmount,
        cooldownSec: config.cooldownSec,
        dailyLimit: config.dailyLimit,
      },
      create: config,
    });
  }
  console.log(`Seeded ${activityConfigs.length} activity XP configs`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
