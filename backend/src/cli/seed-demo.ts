/**
 * Jednorazowe zasilenie bazy danymi na pokaz — maksimum danych z planu darmowego SportAPI (50 zapytań/mies.).
 * Kolejność wg "danych na zapytanie"; skrypt przerywa, gdy wyczerpie SEED_MAX_CALLS lub limit planu.
 *
 *   live      1 zapytanie  → wszystkie mecze trwające teraz (setki)
 *   kalendarz 1/dzień      → wszystkie zaplanowane mecze dnia (SEED_DAYS, domyślnie 4: dziś + 3)
 *   tabele    2/liga       → SEED_LEAGUES (domyślnie La Liga, Premier League, Ekstraklasa, Bundesliga, Serie A)
 *   drużyny   1/drużyna    → ostatnie ~30 meczów; SEED_TEAMS (ID) + SEED_TEAM_NAMES (szukane po nazwie w bazie)
 *   szczegóły 4/mecz       → oś czasu, składy, statystyki ostatniego meczu pierwszych SEED_DETAIL_TEAMS drużyn
 *   zawodnicy 2/zawodnik   → profil + zdjęcie; SEED_PLAYERS (ID)
 *   herby     1/herb       → wybrane drużyny, potem rywale, aż do wyczerpania budżetu
 *
 *   docker compose exec backend node dist/cli/seed-demo.js
 */
import { NestFactory } from '@nestjs/core';
import { Prisma } from '@prisma/client';
import { AppModule } from '../app.module.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SportApiService } from '../sport-api/sport-api.service.js';
import { StandingsService } from '../leagues/standings.service.js';
import { TeamsService } from '../teams/teams.service.js';
import { PlayersService } from '../players/players.service.js';
import { MatchesService } from '../matches/matches.service.js';
import { CalendarService } from '../calendar/calendar.service.js';

const list = (v: string | undefined, def: string) =>
  (v ?? def)
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

async function main() {
  process.env['SYNC_ENABLED'] = 'false';
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['warn', 'error'] });
  const prisma = app.get(PrismaService);
  const api = app.get(SportApiService);

  const maxCalls = Number(process.env['SEED_MAX_CALLS'] ?? 48);
  let used = 0;
  const spend = (n: number, what: string) => {
    if (used + n > maxCalls) {
      console.log(`⏹  budżet (${used}/${maxCalls}) — pomijam: ${what}`);
      return false;
    }
    used += n;
    return true;
  };
  const step = async (label: string, fn: () => Promise<unknown>) => {
    try {
      console.log(`✓ ${label}: ${String(await fn())}`);
    } catch (err) {
      console.log(`✗ ${label}: ${err instanceof Error ? err.message : String(err)}`);
    }
  };
  const logo = async (type: 'team' | 'player', apiId: number) => {
    const has = await prisma.cachedImage.findUnique({ where: { entityType_apiId: { entityType: type, apiId } } });
    if (has || !spend(1, `${type} image ${apiId}`)) return;
    const img = await api.fetchImage(type, apiId);
    if (!img) return console.log(`✗ ${type} image ${apiId}`);
    await prisma.cachedImage.create({
      data: { entityType: type, apiId, content: new Uint8Array(img.content), contentType: img.contentType.slice(0, 100) },
    });
    console.log(`✓ ${type} image ${apiId}`);
  };

  try {
    // 1) mecze na żywo
    if (spend(1, 'live')) await step('mecze na żywo', async () => (await app.get(MatchesService).syncLiveMatches()).length);

    // 2) kalendarz
    const days = Number(process.env['SEED_DAYS'] ?? 4);
    for (let i = 0; i < days; i++) {
      const date = new Date(Date.now() + i * 86_400_000).toISOString().slice(0, 10);
      if (!spend(1, `calendar ${date}`)) break;
      await step(`kalendarz ${date}`, () => app.get(CalendarService).syncDates([date]));
    }

    // 3) tabele lig
    for (const l of list(process.env['SEED_LEAGUES'], '8,17,202,35,23')) {
      if (!spend(2, `league ${l}`)) break;
      await step(`tabela ligi ${l}`, () => app.get(StandingsService).syncLeague(l));
    }

    // 4) drużyny: po ID + po nazwie (np. polskie kluby znalezione w tabeli Ekstraklasy)
    const teamIds = list(process.env['SEED_TEAMS'], '2817,2829,2672,17,44,1644').map(Number);
    for (const name of list(process.env['SEED_TEAM_NAMES'], 'Legia,Lech Poznań')) {
      const t = await prisma.team.findFirst({ where: { name: { contains: name } }, orderBy: { id: 'asc' } });
      if (t) teamIds.push(t.apiId);
      else console.log(`? brak drużyny "${name}" w bazie`);
    }
    for (const t of teamIds) {
      if (!spend(1, `team ${t}`)) break;
      await step(`ostatnie mecze drużyny ${t}`, () => app.get(TeamsService).scoutLastMatches(t, 30));
    }

    // 5) pełne szczegóły ostatniego meczu wybranych drużyn
    const detailTeams = list(process.env['SEED_DETAIL_TEAMS'], '2817,2829').map(Number);
    if (teamIds.length > detailTeams.length && !process.env['SEED_DETAIL_TEAMS']) detailTeams.push(teamIds[teamIds.length - 2]!);
    for (const t of detailTeams) {
      const team = await prisma.team.findUnique({ where: { apiId: t } });
      if (!team) continue;
      const m = await prisma.liveMatch.findFirst({
        where: { OR: [{ homeTeamId: team.id }, { awayTeamId: team.id }], statsJson: { equals: Prisma.DbNull }, startDatetime: { lt: new Date() } },
        orderBy: [{ startDatetime: 'desc' }],
      });
      if (!m || !spend(4, `match ${m.apiId}`)) continue;
      await step(`szczegóły meczu ${m.apiId}`, async () => {
        await app.get(MatchesService).fetchMatchDetails(m.id, m.apiId);
        return 'ok';
      });
    }

    // 6) zawodnicy (profil + zdjęcie)
    for (const p of list(process.env['SEED_PLAYERS'], '41789,1402912').map(Number)) {
      if (!spend(1, `player ${p}`)) break;
      await step(`zawodnik ${p}`, async () => (await app.get(PlayersService).getOrFetch(p))?.name ?? '—');
      await logo('player', p);
    }

    // 7) herby: wybrane drużyny, potem rywale z ostatnich meczów
    for (const t of teamIds) await logo('team', t);
    const rivals = await prisma.liveMatch.findMany({
      where: { OR: [{ homeTeam: { apiId: { in: detailTeams } } }, { awayTeam: { apiId: { in: detailTeams } } }] },
      include: { homeTeam: true, awayTeam: true },
      orderBy: [{ startDatetime: 'desc' }],
      take: 10,
    });
    for (const m of rivals) for (const t of [m.homeTeam, m.awayTeam]) if (t && used < maxCalls) await logo('team', t.apiId);

    console.log(`\nZużyte zapytania: ${used}/${maxCalls}`);
    console.log('limity:', JSON.stringify(await api.quotaStatus()));
  } finally {
    await app.close();
  }
  process.exit(0);
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? (err.stack ?? err.message) : String(err));
  process.exit(1);
});
