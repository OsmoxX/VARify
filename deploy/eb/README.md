# Wdrożenie na AWS Elastic Beanstalk (+ CloudFront)

Jedna instancja EC2 (t3.small, bez load balancera) z całym stackiem w Docker Compose:
`nginx` (port 80) → `/api`, `/socket.io` → NestJS, reszta → Next.js; MySQL i Redis w kontenerach.
Przed EB stoi CloudFront — daje darmowy adres `https://xxxx.cloudfront.net` (HTTPS jest wymagany
do instalacji PWA i Web Push). Obrazy tylko kopiują gotowe artefakty, więc EC2 niczego nie kompiluje.

## Nowa wersja

```bash
./deploy/eb/build-bundle.sh            # → deploy/eb/out/varify-<data>.zip
B=elasticbeanstalk-eu-north-1-<ACCOUNT_ID>; Z=$(ls deploy/eb/out/*.zip | tail -1); V=$(basename $Z .zip)
aws s3 cp $Z s3://$B/varify/$V.zip
aws elasticbeanstalk create-application-version --application-name varify --version-label $V --source-bundle S3Bucket=$B,S3Key=varify/$V.zip
aws elasticbeanstalk update-environment --environment-name varify-prod --version-label $V
```

## Właściwości środowiska (EB → Configuration → Updates, monitoring, and logging → Environment properties)

`DB_PASSWORD`, `JWT_SECRET`, `VAPID_*`, `FRONTEND_URL` (adres CloudFront), `SYNC_ENABLED=false`,
`SPORT_API_MONTHLY_LIMIT`, opcjonalnie `SPORT_API_KEY`, `GROQ_API_KEY`, klucze Stripe.
EB zapisuje je do `.env` obok `docker-compose.yml`.

## Dane na pokaz i konto demo (przez SSM, bez SSH)

```bash
docker compose exec backend node dist/cli/seed-demo.js                 # ~45 zapytań SportAPI, patrz nagłówek pliku
docker compose exec backend node dist/cli/set-tier.js you@mail.com PREMIUM
```

## Koszty

Darmowy plan AWS: zużywa tylko kredyty (t3.small ≈ 16 USD/mies., publiczny IPv4 ≈ 3,6 USD/mies., dysk ≈ 1,5 USD/mies.;
CloudFront w darmowym limicie). Po pokazie: `aws elasticbeanstalk terminate-environment --environment-name varify-prod`
oraz wyłączenie i usunięcie dystrybucji CloudFront.
