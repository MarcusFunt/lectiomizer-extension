> Upstream service reference. The checked-in Worker configuration targets the upstream domain. This personal fork does not claim to operate that service. Configure and review a separate deployment before running one. See [privacy notes](../PRIVACY.md).

# Lectiomizer-stemmer (server)

En lille server til **lærer- og lokalebedømmelser** i Lectiomizer: elever kan give en lærer eller et lokale 👍
eller 👎, højst én stemme per lærer/lokale, som de kan ændre eller fjerne. Serveren gemmer kun HMAC-hashes, ±1 og en dato. Den gemmer aldrig
navne, rå id'er eller IP-adresser.

- En Cloudflare Worker med D1 (Cloudflares SQLite). Ingen afhængigheder i selve Workeren.
- Endpoints på `https://lectiomizer.turtlezz.dk`: `PUT /v1/vote`, `POST /v1/tally` og `POST /v1/tallies`
  (bedømmelser), `POST /v1/install` og `GET /v1/stats` (installationstal) samt `PUT`/`DELETE /v1/feed` og
  `GET /v1/feed/<token>.ics` (kalenderlinks, se nedenfor). Der er også POST /v1/session til Turnstile-verifikation. Desuden en Cron Trigger, der
  hver nat sletter stemmer, som er mere end et år gamle, og kalendere, der ikke er opdateret i 30 dage.

## Udvikling

```sh
cd server
npm install
npm test            # vitest, med node:sqlite i stedet for D1
npm run typecheck
npm run build       # samler Workeren i én fil: dist/worker.js
```

Kræver Node ≥ 22.18 til tests og opt-out-scriptet.

## Hemmeligheder

| Navn | Hvor | Betydning |
| --- | --- | --- |
| `PEPPER` | Worker-secret + `server/.env` | Nøglen til alle hashes, mindst 32 tegn. Opt-out-scriptet skal bruge samme værdi. |
| `CLIENT_KEY` | Worker-secret + `server/.env` | Fartbump: udvidelsen sender den i `X-Lectiomizer-Key`. Samme værdi som `WXT_VOTES_KEY` i udvidelsens `.env`. |

Workeren svarer `503 {"error":"not_configured"}`, indtil `PEPPER`, `CLIENT_KEY` og D1-bindingen `DB` er sat.
Begge `.env`-filer er i `.gitignore`. Gem også værdierne i en password manager.

**Skift aldrig `PEPPER`**, når serveren først kører. Alle stemmer og fravalg er gemt under hashes af den, så en ny
nøgle gør dem forældreløse, og fravalgte lærere kan igen bedømmes.

`CLIENT_KEY` er **ikke** en rigtig hemmelighed. Den ligger i den udgivne udvidelse, og alle kan pakke den ud.
Den stopper kun tilfældige scripts. Skal den skiftes, så sæt en ny i både Workeren og `.env` og udgiv en ny
version af udvidelsen. Gamle versioner holder op med at kunne stemme.

Valgfrie Worker-variabler: `ALLOWED_ORIGINS` (kommasepareret, `*` til sidst er jokertegn), `RATE_PER_MINUTE`
(60), `VOTES_PER_HOUR` (20), `VOTES_PER_HOUR_V6` (30), `STUDENTS_PER_IP` (100), `STUDENTS_PER_IP_V6` (3),
`TURNSTILE` (`optional`/`required`), `INSTALLS_PER_HOUR` (60) og `FEEDS_PER_HOUR` (120). Tallene i parentes er
standarderne i koden. De rigtige grænser sættes kun i dashboardet (Settings → Variables and Secrets), ikke i
`wrangler.toml`, så det offentlige repo ikke viser dem. `keep_vars = true` gør, at `npm run deploy` lader dem stå.

## Sådan virker det

```
teacherKey = HMAC-SHA256(PEPPER, "teacher:" + schoolId + ":" + laererid)
roomKey    = HMAC-SHA256(PEPPER, "room:" + schoolId + ":" + lokale-id)
voterKey   = HMAC-SHA256(PEPPER, "voter:" + schoolId + ":" + elevid + ":" + teacherKey)   (roomKey for lokaler)
```

Lokaler bruger samme tabeller og regler som lærere (`roomKey` står i `teacher_key`). Præfikset holder et lokale og
en lærer med samme id adskilt. Lokaler kan ikke fravælges.

Udvidelsen sender `schoolId`, `teacherId` (Lectios `laererid`) og `studentId` (elevens `elevid`) over HTTPS.
Workeren hasher dem med det samme og glemmer de rå værdier. `voterKey` er per lærer, så den samme elevs stemmer
på forskellige lærere ikke kan kædes sammen i databasen.

| Tabel | Kolonner |
| --- | --- |
| `votes` | `teacher_key`, `voter_key`, `value` (−1 eller 1), `updated_at` (kun dato), PK `(teacher_key, voter_key)` |
| `optouts` | `teacher_key`, `created_at` (kun dato) |
| `bursts` | `teacher_key`, `window` (nummeret på det aktuelle 15-minutters vindue), `count` |
| `installs` | `day` (kun dato), `count`: antal nye installationer den dag. Ingen id'er |

Tabellerne oprettes automatisk ved første kald. `bursts` er tællere til burst-grænsen. Rækker fra tidligere
vinduer slettes ved hver ny stemme, så de kun lever ca. 15 minutter.

### Optælling af installationer

Udvidelsen kalder `POST /v1/install` (uden body, med `X-Lectiomizer-Key`) én gang, når den bliver installeret
(`src/lib/install-ping.ts`). Workeren lægger én til dagens række i `installs` og gemmer intet andet. Højst
`INSTALLS_PER_HOUR` (60) per IP i timen. I Firefox sendes den kun, hvis eleven har ladet "tekniske data"
(`technicalAndInteraction`) være slået til i installationsdialogen.

`GET /v1/stats` svarer `{installs}` (summen af alle dage) til alle origins uden nøgle, så hjemmesiden kan vise
tallet. Svaret må caches i 5 minutter. Tallet kan pustes op af nogen, der pakker nøglen ud af udvidelsen, så
det er et cirka-tal.

### Kalenderlinks

Til Proton, Apple, Outlook og andre kalendere uden API (udvidelsens `src/lib/sync/feed.ts`, kode her i
`src/feeds.ts`). Udvidelsen laver to tilfældige hemmeligheder på 32 bytes (base64url, 43 tegn): `token`, som er
selve linket, og `write`, som kun udvidelsen kender.

```
id   = hex(SHA-256("feed-id:"   + token))
key  = SHA-256("feed-key:"  + token)          (AES-GCM-256)
hash = hex(SHA-256("feed-write:" + write))
```

| Tabel | Kolonner |
| --- | --- |
| `feeds` | `id`, `write_hash`, `data` (base64 af IV ‖ AES-GCM(gzip(.ics))), `updated_at` (kun dato) |

- `PUT /v1/feed` `{token, write, ics}` med `X-Lectiomizer-Key` og udvidelsens origin. Opretter kalenderen eller
  erstatter den, hvis `write` passer. Ellers `403 {error: "forbidden"}`. `ics` skal være en hel
  iCalendar-fil (`BEGIN:VCALENDAR` … `END:VCALENDAR`, CRLF) på højst 1,5 mio. tegn. Svarer `204`.
- `DELETE /v1/feed` `{token, write}`. Sletter, hvis `write` passer. `204`, også når den ikke fandtes.
- `GET /v1/feed/<token>.ics` (og `HEAD`): uden nøgle og origin, så kalender-apps kan hente den. Svarer
  `text/calendar` med `Cache-Control: private, max-age=900`, eller `404`. Ingen grænse per IP, fordi
  kalendertjenester henter for mange brugere fra få IP'er.
- Højst `FEEDS_PER_HOUR` (120) uploads per IP i timen. Udvidelsen uploader kun, når kalenderen har ændret
  sig, og ellers én gang i døgnet, så den ikke udløber.

`token` og `write` gemmes og logges aldrig. Uden linket kan ingen, heller ikke med databasen og `PEPPER`, læse
en kalender eller se, hvis den er. Kalenderne bruger ikke `PEPPER`.

### Automatisk sletning

En Cron Trigger kalder Workerens `scheduled()` hver nat (`17 3 * * *`, UTC). Den sletter stemmer, hvis
`updated_at` er mere end ét år gammel (`VOTE_LIFETIME_DAYS` i `src/db.ts`), gamle `bursts`-rækker og
kalendere, der ikke er opdateret i 30 dage (`FEED_LIFETIME_DAYS` i `src/feeds.ts`). En elev,
der stemmer igen eller ændrer sin stemme, får året forfra. Fravalg (`optouts`) udløber ikke.

### API

Begge tager JSON med id'er som strenge af cifre og headeren `X-Lectiomizer-Key`. Id'erne står i body, aldrig i
URL'en.

Til lokaler sendes `roomId` i stedet for `teacherId` (og `roomIds` i stedet for `teacherIds` til `POST /v1/tallies`).
Begge på én gang giver `400`.

- `PUT /v1/vote` `{schoolId, teacherId, studentId, value: 1 | -1 | 0}`. `0` sletter stemmen. Svarer med
  optællingen som nedenfor, eller `403 {optedOut: true}` for en lærer, der har fravalgt bedømmelser.
- `POST /v1/tally` `{schoolId, teacherId, studentId}` svarer med én af:
  - `{score, myVote}`: `score` er antal 👍 minus antal 👎 (kan være negativt), eller `null`, så længe færre end
    5 elever har stemmet på læreren (`MIN_VOTES` i `src/db.ts`). Et lokales `score` vises med det samme. `myVote` er ens egen stemme (−1, 0 eller 1),
    så udvidelsen kan markere den
  - `{optedOut: true}` for en lærer, der har fravalgt

Fejl: `400` ugyldigt input, `401` forkert nøgle, `403` forkert origin, `413` for stor body (> 512 bytes),
`429` rate limit (`rate_limited`) eller burst-grænse (`busy`), `503` ikke sat op.

### Grænser

- Per IP: 60 kald per minut og 20 stemmer per time. Tællerne ligger kun i Workerens hukommelse og er hashet med
  et tilfældigt salt. IP'er skrives aldrig til D1. Hver Cloudflare-isolate har sine egne tællere, så grænsen er
  kun omtrentlig.
- Per lærer: højst 100 stemmeændringer per 15 minutter (`BURST_VOTES` i `src/db.ts`). Tælles i D1 under
  lærerens hash, så den holder på tværs af isolates.

## Deploy

Via dashboardet (sådan blev den sat op):

1. `npm run build` og indsæt `dist/worker.js` som Workerens kode (Workers & Pages → `lectiomizer-votes` → Edit code).
2. Binding: D1-databasen `lectiomizer-votes` som `DB` (oprettet med EU-jurisdiktion).
3. Secrets: `PEPPER` og `CLIENT_KEY` fra `server/.env`.
4. Observability: Workers Logs slået til, automatiske invocation logs og Traces slået fra. `workers.dev` og Preview URLs slået fra.
5. Cron Trigger: Settings → Trigger events → Add → Cron trigger, `17 3 * * *`.
6. Custom domain: `lectiomizer.turtlezz.dk`.

Eller med wrangler (installeret med `npm install` her i `server/`; D1-databasens id står allerede i `wrangler.toml`): kør `npx wrangler login`,
`npx wrangler secret put PEPPER`, `npx wrangler secret put CLIENT_KEY` og `npm run deploy`.

Hjemmesiden (`website/`) bliver lagt op sammen med Workeren som statiske filer (`[assets]` i `wrangler.toml`). Workeren kører først på hvert kald: `http://` sendes videre til `https://` (301), stier uden for `/v1/` får hjemmesidens filer med en HSTS-header, og `/v1/*` er API'et.

Bemærk: Cloudflare ser IP-adresser, når forespørgsler passerer dets net, ligesom enhver vært eller proxy. Vi
logger dem ikke. Workers Logs gemmer kun applikationens fejltyper og antal slettede udløbne poster;
automatiske invocation logs er slået fra, så kalenderlinkenes hemmelige tokens ikke havner i adgangslogs.

## Fravalg (opt-out) fra lærere

Lærere fravælger ved at skrive til **ov@turtlezz.dk** med deres skole og navn. Der er bevidst intet endpoint til
det. Driftsansvarlig gør sådan:

1. **Find skolens id.** Det er tallet i lærerens Lectio-adresser: `https://www.lectio.dk/lectio/<skole-id>/…`
   (fx `123`).
2. **Find lærerens `laererid`.** Åbn lærerens skema i Lectio (Skema → Find skema → Lærere → læreren). Adressen
   ender på `SkemaNy.aspx?laererid=<laererid>`. I Lectiomizer er det tallet sidst i adressen på lærerens side.
   Tjek navnet på siden, så det er den rigtige lærer.
3. **Kør scriptet på din egen computer** i `server/`. Det læser `PEPPER` fra `server/.env`:

   ```sh
    npm run optout -- <skole-id> <laererid>
   ```

   Det skriver tre SQL-linjer, som kun indeholder lærerens hash, aldrig id'erne. Indsæt dem i Cloudflare →
   Storage & Databases → D1 → `lectiomizer-votes` → Console og kør dem. De spærrer først for nye stemmer og
   sletter derefter lærerens stemmer, så resultatet er rigtigt, selv hvis linjerne køres én ad gangen. Med
   `--remote` kører scriptet dem selv med wrangler (kræver `npx wrangler login`).
   Start kommandoen med et mellemrum (som ovenfor), så id'erne ikke havner i shell-historikken (kræver
   `HISTCONTROL=ignorespace` i bash; zsh: `setopt HIST_IGNORE_SPACE`).
4. **Svar læreren**, fx: "Du er nu fravalgt. Alle stemmer om dig er slettet, og der kan ikke afgives nye. Elever
   med Lectiomizer ser i stedet 'Læreren har fravalgt bedømmelser'."
5. **Slet mailen** (eller gem den kun så længe, du skal kunne dokumentere fravalget).

Håndtér henvendelsen **inden for 30 dage**. Det er GDPR's frist for at svare på en anmodning (art. 12, stk. 3).
Gør det helst med det samme.

Hvis en lærer senere vil bedømmes igen:

```sh
 npm run optout:undo -- <skole-id> <laererid>
```

Kør den udskrevne SQL i D1-konsollen (eller tilføj `--remote`). Det fjerner kun spærringen. De slettede stemmer
kommer ikke igen.

## Kendte begrænsninger

- **Serveren kan ikke verificere, at en stemme kommer fra en rigtig elev.** Den ser kun tre tal. Elev-id'er står
  i Lectio for alle på skolen, så nogen kan stemme i en andens navn eller finde på id'er og stemme mange gange.
  Rate limiting per IP gør det kun langsommere.
  `CLIENT_KEY` ændrer ikke på det. Den ligger i den udgivne udvidelse.
- Mange elever på samme skolenetværk deler ofte én offentlig IP. `VOTES_PER_HOUR` kan derfor ramme ærlige
  elever. Hæv grænsen, hvis det sker.
- Burst-grænsen (100 per 15 minutter per lærer) er høj nok til, at flere klasser kan stemme på samme tid, men
  stopper derfor også kun store angreb. Afviste stemmer fortrydes stille i udvidelsen.
- Rate limits per IP er per Cloudflare-isolate og derfor kun omtrentlige.
- Hashene er pseudonymer, ikke fuld anonymisering. Uden `PEPPER` kan ingen regne baglæns. Med både
  databasen og `PEPPER` kunne man prøve alle `laererid`/`elevid` på en skole igennem og finde, hvem der har
  stemt hvad. Beskyt nøglen derefter.
- Tallet vises først, når mindst 5 har stemt, så en enkelt stemme ikke kan gættes. Den, der ser tallet ændre
  sig, kan stadig se, *at* nogen har stemt lige nu, og ved at fjerne og give sin egen stemme kan man se, hvad
  tallet er uden den.

If TURNSTILE=required, set TURNSTILE_SECRET before enabling vote writes. A missing or blank secret makes vote writes and verification-session creation return 503 until configured.

## Turnstile and deployment scope

The Worker supports off, optional and required Turnstile modes in src/session.ts. In required mode, a missing TURNSTILE_SECRET prevents session creation and vote writes. A successful POST /v1/session returns a short-lived signed session for vote requests. Configure the matching verification page and secrets for a deployment you control. The checked-in wrangler.toml names the upstream service and database. Do not deploy it unchanged for this personal fork.