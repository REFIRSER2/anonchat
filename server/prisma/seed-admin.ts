import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const phone = process.argv[2];

  if (!phone) {
    // If no phone given, promote the first user
    const firstUser = await prisma.user.findFirst({ orderBy: { createdAt: 'asc' } });
    if (!firstUser) {
      console.log('No users found. Register a user first.');
      return;
    }
    await prisma.user.update({
      where: { id: firstUser.id },
      data: { isAdmin: true },
    });
    console.log(`Promoted first user to admin: ${firstUser.nickname} (#${firstUser.uniqueTag}) - ${firstUser.phone}`);
    return;
  }

  const user = await prisma.user.findUnique({ where: { phone } });
  if (!user) {
    console.log(`No user found with phone: ${phone}`);
    return;
  }

  await prisma.user.update({
    where: { id: user.id },
    data: { isAdmin: true },
  });
  console.log(`Promoted to admin: ${user.nickname} (#${user.uniqueTag}) - ${user.phone}`);
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
