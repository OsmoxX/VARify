/**
 * Jednorazowe zasilenie bazy danymi na pokaz — przy minimalnym zużyciu SportAPI (plan darmowy).
 * Kolejność wg priorytetu; skrypt przerywa, gdy skończy się budżet (SEED_MAX_CALLS).
 *
 *   SEED_LEAGUES     ID turniejów (tabele):        domyślnie 8,17,202 (La Liga, Premier League, Ekstraklasa)
 *   SEED_TEAMS       ID drużyn (ostatnie mecze):   domyślnie 2817,2829 (Barcelona, Real Madryt)
 *   SEED_PLAYERS     ID zawodników (profil+zdjęcie): domyślnie 41789 (Robert Lewandowski)
 *   SEED_DETAILS     ile ostatnich meczów każdej drużyny z pełnymi szczegółami (4 zapytania/mecz): 1
 *   SEED_MAX_CALLS   twardy limit zapytań tego uruchomienia: 45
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

const ids = (v: string | undefined, def: string) =>
  (v ?? def)
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

async function main() {
  process.env['SYNC_ENABLED'] = 'false';
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['warn', 'error'] });
  const prisma = app.get(PrismaService);
  const api = app.get(SportApiService);

  const maxCalls = Number(process.env['SEED_MAX_CALLS'] ?? 45);
  let used = 0;
  const spend = (n: number, what: string) => {
    if (used + n > maxCalls) {
      console.log(`⏹  budżet (${maxCalls}) — pomijam: ${what}`);
      return false;
    }
    used += n;
    return true;
  };

  const logo = async (type: 'team' | 'player', apiId: number) => {
    const has = await prisma.cachedImage.findUnique({ where: { entityType_apiId: { entityType: type, apiId } } });
    if (has || !spend(1, `${type} image ${apiId}`)) return;
    const img = await api.fetchImage(type, apiId);
    if (img) {
      await prisma.cachedImage.create({
        data: { entityType: type, apiId, content: new Uint8Array(img.content), contentType: img.contentType.slice(0, 100) },
      });
    }
  };

  try {
    const teams = ids(process.env['SEED_TEAMS'], '2817,2829').map(Number);
    const players = ids(process.env['SEED_PLAYERS'], '41789').map(Number);
    const leagues = ids(process.env['SEED_LEAGUES'], '8,17,202');
    const details = Number(process.env['SEED_DETAILS'] ?? 1);

    // 1) ostatnie mecze wybranych drużyn (1 zapytanie / drużyna)
    for (const t of teams) {
      if (!spend(1, `team ${t} last matches`)) break;
      const n = await app.get(TeamsService).scoutLastMatches(t, 10);
      console.log(`✓ drużyna ${t}: ${n} ostatnich meczów`);
    }
    // 2) zawodnicy (1 + zdjęcie)
    for (const p of players) {
      if (!spend(1, `player ${p}`)) break;
      const pl = await app.get(PlayersService).getOrFetch(p);
      console.log(`✓ zawodnik ${p}: ${pl?.name ?? '—'}`);
      await logo('player', p);
    }
    // 3) pełne szczegóły ostatnich meczów drużyn (oś czasu, składy, statystyki — 4 zapytania / mecz)
    for (const t of teams) {
      const team = await prisma.team.findUnique({ where: { apiId: t } });
      if (!team) continue;
      const recent = await prisma.liveMatch.findMany({
        where: { OR: [{ homeTeamId: team.id }, { awayTeamId: team.id }], statsJson: { equals: Prisma.DbNull } },
        orderBy: [{ startDatetime: 'desc' }],
        take: details,
      });
      for (const m of recent) {
        if (!spend(4, `match ${m.apiId} details`)) break;
        await app.get(MatchesService).fetchMatchDetails(m.id, m.apiId);
        console.log(`✓ mecz ${m.apiId}: szczegóły`);
      }
    }
    // 4) herby wybranych drużyn
    for (const t of teams) await logo('team', t);
    // 5) tabele lig (2 zapytania / liga)
    for (const l of leagues) {
      if (!spend(2, `league ${l} standings`)) break;
      const rows = await app.get(StandingsService).syncLeague(l);
      console.log(`✓ liga ${l}: ${rows} wierszy tabeli`);
    }
    // 6) herby rywali z ostatnich meczów (tyle, ile zostało budżetu)
    const rivals = await prisma.liveMatch.findMany({
      where: { OR: [{ homeTeam: { apiId: { in: teams } } }, { awayTeam: { apiId: { in: teams } } }] },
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
