/**
 * Nadanie planu bez Stripe (np. konto demo na zaliczenie):
 *   docker compose exec backend node dist/cli/set-tier.js user@example.com PREMIUM
 */
import { PrismaClient, SubscriptionTier } from '@prisma/client';

async function main() {
  const [email, tierArg] = process.argv.slice(2);
  const tier = (tierArg ?? '').toUpperCase() as SubscriptionTier;
  if (!email || !Object.values(SubscriptionTier).includes(tier)) {
    console.error(`Użycie: set-tier <email> <${Object.values(SubscriptionTier).join('|')}>`);
    process.exit(2);
  }
  const prisma = new PrismaClient();
  try {
    const user = await prisma.user.findUnique({ where: { email }, select: { id: true } });
    if (!user) throw new Error(`Brak użytkownika ${email}`);
    await prisma.profile.upsert({ where: { userId: user.id }, create: { userId: user.id, tier }, update: { tier } });
    console.log(`✓ ${email} → ${tier}`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
