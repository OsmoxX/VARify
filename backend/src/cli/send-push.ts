/**
 * Testowe powiadomienie Web Push do użytkownika (odpowiednik Django dev_views.simulate_match_event).
 *
 *   docker compose exec backend node dist/cli/send-push.js <email|id|all> [goal|red|var|status] [opcje]
 *   docker compose exec backend node dist/cli/send-push.js you@mail.pl goal
 *   docker compose exec backend node dist/cli/send-push.js 1 --title "⚽ GOL!" --body "Mbappé 23'" --url /match/12
 *
 * Opcje: --title, --body, --url (domyślnie strona meczu Real–Barcelona, jeśli jest w bazie).
 */
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { PushService } from '../notifications/push.service.js';

const PRESETS: Record<string, { title: string; body: string }> = {
  goal: { title: '⚽ GOL! Real Madryt 1 : 0 FC Barcelona', body: "Kylian Mbappé (23') — asysta: Vinícius Júnior" },
  red: { title: '🟥 Czerwona kartka — FC Barcelona', body: "Ronald Araújo (58') wylatuje z boiska" },
  var: { title: '📺 VAR: gol anulowany', body: "Real Madryt 1 : 0 FC Barcelona — spalony Lewandowskiego (71')" },
  status: { title: '⏱️ Koniec meczu', body: 'Real Madryt 2 : 1 FC Barcelona' },
};

function opt(args: string[], name: string): string | undefined {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
}

async function main() {
  const args = process.argv.slice(2);
  const target = args[0];
  if (!target) {
    console.error('Użycie: send-push <email|id|all> [goal|red|var|status] [--title T] [--body B] [--url /ścieżka]');
    process.exit(2);
  }
  const preset = PRESETS[args[1] && !args[1].startsWith('--') ? args[1] : 'goal'] ?? PRESETS['goal']!;

  process.env['SYNC_ENABLED'] = 'false';
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['warn', 'error'] });
  try {
    const prisma = app.get(PrismaService);
    const userIds =
      target === 'all'
        ? (await prisma.pushSubscription.findMany({ select: { userId: true }, distinct: ['userId'] })).map((s) => s.userId)
        : [
            (
              await prisma.user.findFirst({
                where: /^\d+$/.test(target) ? { id: Number(target) } : { email: target },
                select: { id: true },
              })
            )?.id,
          ].filter((x): x is number => typeof x === 'number');
    if (userIds.length === 0) throw new Error(`Nie znaleziono użytkownika: ${target}`);

    const devices = await prisma.pushSubscription.count({ where: { userId: { in: userIds } } });
    if (devices === 0) throw new Error('Użytkownik nie ma zarejestrowanych urządzeń (włącz powiadomienia w Ustawieniach konta)');

    let url = opt(args, 'url');
    if (!url) {
      const m = await prisma.liveMatch.findFirst({
        where: { homeTeam: { name: { contains: 'Real Madrid' } }, awayTeam: { name: { contains: 'Barcelona' } } },
        select: { id: true },
      });
      url = m ? `/match/${m.id}` : '/';
    }
    const sent = await app.get(PushService).sendToUsers(userIds, {
      title: opt(args, 'title') ?? preset.title,
      body: opt(args, 'body') ?? preset.body,
      url,
      key: `test-${Date.now()}`,
      force: true,
    });
    console.log(`✓ wysłano ${sent}/${devices} powiadomień (użytkownicy: ${userIds.join(', ')}, link: ${url})`);
  } finally {
    await app.close();
  }
  process.exit(0);
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
