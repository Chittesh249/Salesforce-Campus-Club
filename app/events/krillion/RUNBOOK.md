# Krillion — Event-Day Runbook

Owner: **M6 (Infra, Data, QA)**

---

## 1. Roles & Contacts (fill in before event day)

| Role | Name | Phone / WhatsApp | Responsibility |
| --- | --- | --- | --- |
| M6 — Infra Lead | `<name>` | `<contact>` | VPS, Docker, Postgres/Redis health, backups, logs |
| M5 — Host Operator | `<name>` | `<contact>` | Runs `/events/krillion/host`, controls rounds & review queue |
| M2 — Server On-Call | `<name>` | `<contact>` | Realtime server bugs, restart recovery |
| M3 — AI Review Lead | `<name>` | `<contact>` | LLM timeouts, review queue guidance, bank updates |
| M4 — Frontend On-Call | `<name>` | `<contact>` | Player phone issues, QR/join link |
| M1 — Scoring / Core | `<name>` | `<contact>` | Dispute resolution, scoring check script |
| Club Faculty / Venue | `<name>` | `<contact>` | Room Wi-Fi, projector, power |

---

## 2. Pre-Event Checklist

### T-24 Hours
- [ ] Staging/production VPS running `postgres`, `redis`, `server`, `caddy`.
- [ ] Strong unique secrets set in VPS `.env` (`JWT_SECRET`, `HOST_SECRET`, `POSTGRES_PASSWORD`, fresh `JOIN_CODE`).
- [ ] `content/game.json` reviewed by two people, seeded cleanly (`pnpm db:seed`), and verified (`SELECT position, text FROM questions ORDER BY position;`).
- [ ] Nightly backup cron active (`infra/scripts/backup-postgres.sh`) and one backup tested with `pg_restore --list`.
- [ ] UptimeRobot (or equivalent) pinging `https://play.<club-domain>/api/health`.
- [ ] Load test passed against staging (p95 < 300 ms).
- [ ] `NEXT_PUBLIC_SERVER_URL` and `CORS_ORIGIN` verified in production builds.
- [ ] `infra/monitoring/dashboard.html` tested on operator laptop.

### T-1 Hour
- [ ] Take a fresh pre-event database snapshot:
  ```bash
  /opt/krillion/infra/scripts/backup-postgres.sh
  ```
- [ ] Verify all containers healthy:
  ```bash
  docker compose -f infra/docker-compose.prod.yml --env-file .env --profile app ps
  ```
- [ ] Verify `/api/health` returns `{ "ok": true, "redis": true, "db": true }`.
- [ ] Host logs into `/events/krillion/host` (never display host screen on projector!).
- [ ] Test join on 2 real phones (one campus Wi-Fi, one cellular).
- [ ] Open `docker logs -f krillion-prod-server` and `infra/monitoring/dashboard.html` on M6 laptop.
- [ ] Prepare QR code pointing to `https://<club-site>/events/krillion` with `JOIN_CODE`.

---

## 3. Start / Stop Commands

### Local Development
```bash
cd app/events/krillion
cp .env.example .env
pnpm install
docker compose up -d
pnpm db:migrate
pnpm db:seed
pnpm dev
```

Stop local services (keeps volumes):
```bash
docker compose down
```

### Production (VPS)
Start:
```bash
cd /opt/krillion
docker compose -f infra/docker-compose.prod.yml --env-file .env --profile app up -d
```

Stop (keeps persistent Postgres, Redis, and Caddy volumes):
```bash
docker compose -f infra/docker-compose.prod.yml --env-file .env --profile app down
```

Tail logs:
```bash
docker logs -f --tail 100 krillion-prod-server
docker logs -f --tail 100 krillion-prod-caddy
```

---

## 4. Safe Restart Procedures

### Restart Game Server (safe mid-game)
The server recovers round state from Redis/Postgres and reschedules timers from the authoritative `endsAt`.
```bash
docker compose -f infra/docker-compose.prod.yml --env-file .env --profile app restart server
curl -s https://play.<club-domain>/api/health
```
Tell the host to verify the status bar reconnected and check whether the current round needs to be resumed/paused.

### Restart Redis (AOF persistence enabled)
```bash
docker compose -f infra/docker-compose.prod.yml --env-file .env restart redis
docker exec krillion-prod-redis redis-cli ping
docker compose -f infra/docker-compose.prod.yml --env-file .env --profile app restart server
```

### Restart Postgres (pause round first if possible!)
1. Host clicks **Pause** on `/events/krillion/host`.
2. Restart Postgres:
   ```bash
   docker compose -f infra/docker-compose.prod.yml --env-file .env restart postgres
   docker exec krillion-prod-postgres pg_isready -U krillion -d krillion
   ```
3. Restart server so pool reconnects cleanly and verify `/api/health`.
4. Host clicks **Resume**.

---

## 5. Resetting or Skipping a Broken Question

### Option A — Emergency Skip (preferred during live event)
1. On `/events/krillion/host`, click **Skip question**.
2. Confirm the dialog — the question is marked complete with no scores awarded.
3. Click **Start question** to move to the next question.

### Option B — Full Database Reset (ONLY before event starts or between completely separate sessions)
Take a backup first, then:
```bash
/opt/krillion/infra/scripts/backup-postgres.sh
NODE_ENV=production pnpm db:reset -- --force --seed
```
Also clear Redis state before reopening lobby:
```bash
docker exec krillion-prod-redis redis-cli FLUSHDB
```

---

## 6. Backup & Restore

### Manual Backup
```bash
/opt/krillion/infra/scripts/backup-postgres.sh
```

### Restore from Backup
1. Stop the game server:
   ```bash
   docker compose -f infra/docker-compose.prod.yml --env-file .env --profile app stop server
   ```
2. Restore dump:
   ```bash
   docker exec -i krillion-prod-postgres pg_restore -U krillion -d krillion --clean --if-exists < infra/backups/<dump-file>.dump
   ```
3. Start server and check `/api/health`:
   ```bash
   docker compose -f infra/docker-compose.prod.yml --env-file .env --profile app start server
   curl -s https://play.<club-domain>/api/health
   ```

---

## 7. Incident Contingency Plans

### Room Wi-Fi Fails / Severe Packet Loss
1. Host immediately clicks **Pause** to freeze the active timer.
2. Announce players can switch to **mobile data (4G/5G)** — refreshing preserves their session via `sessionStorage` and `state:snapshot`.
3. If venue AP is overloaded, ask players to stay on cellular; do NOT force restart the server unless `/api/health` fails.
4. Resume once connectivity stabilizes.
5. Backup plan: host shares live question on projector and allows extra time if needed via Pause/Resume.

### LLM API Slow / Outage / Rate-Limited
- Do **NOT** panic or restart Postgres/Redis.
- Verification automatically converts timeouts/errors to `pending` so no player is unfairly rejected.
- If the queue grows too slow, host waits for drain in `VERIFYING`, then resolves the grouped cards in `REVIEW` (assign existing answers, create new canonical answers, or reject).
- Only use **Continue anyway** (`round:forceContinue`) after drain if you intentionally want unresolved pending groups marked invalid.

### VPS High Memory / Unresponsive
1. Check resource usage: `docker stats --no-stream`.
2. Check Redis memory: `docker exec krillion-prod-redis redis-cli info memory | grep used_memory_human`.
3. If server OOMs, restart only `server` first; Postgres/Redis data remains persisted on volumes.

---

## 8. Post-Event Wrap-Up

- [ ] Export final DB backup with `backup-postgres.sh` and store off-VPS copy.
- [ ] Export final leaderboard & submission statistics for club records.
- [ ] Rotate `JOIN_CODE`, `HOST_SECRET`, and `JWT_SECRET` before the next event.
- [ ] Log any issues encountered into GitHub issues for the next release.
