> [!WARNING]
> **Development build: not ready for everyday use or as a replacement for official Lectio.**
> Use official Lectio for submissions, deadlines, and anything time-sensitive. Exam work belongs in the portal your school specifies. Automated checks use synthetic data; a non-graded live hand-in pilot and release verification are still outstanding. Do not enable automatic takeover or rely on reminders alone.
>
> **Udviklingsversion: ikke klar til daglig brug.** Brug officiel Lectio til afleveringer, frister og andre vigtige handlinger.

> **Lectiomizer Personal is a modified, unofficial fork.** The original project is [Lectiomizer by Oscar Vejgaard](https://github.com/Turtlezztz/lectiomizer-extension). This fork changes session and data handling, adds a private guest view and submission checks, and uses separate personal build settings. Original distribution links below are for upstream, not these builds. See [LICENSE.md](LICENSE.md).

<div align="center">

<img src="docs/logo.svg" alt="Lectiomizer" width="112" height="112">

# Lectiomizer

**Et hurtigt og moderne Lectio: dit skema, dine opgaver, beskeder og karakterer samlet ét sted.**

En udvidelse til Firefox og Chrome, der åbner sin egen app med det Lectio-login, du allerede har.

[![Seneste version](https://img.shields.io/github/v/release/Turtlezztz/lectiomizer-extension?label=version&color=d43b40&style=flat-square)](https://github.com/Turtlezztz/lectiomizer-extension/releases/latest)
[![Downloads](https://img.shields.io/github/downloads/Turtlezztz/lectiomizer-extension/total?color=d43b40&style=flat-square)](https://github.com/Turtlezztz/lectiomizer-extension/releases)
[![Udgivelsesdato](https://img.shields.io/github/release-date/Turtlezztz/lectiomizer-extension?label=udgivet&style=flat-square)](https://github.com/Turtlezztz/lectiomizer-extension/releases/latest)
[![Seneste commit](https://img.shields.io/github/last-commit/Turtlezztz/lectiomizer-extension?label=seneste%20commit&style=flat-square)](https://github.com/Turtlezztz/lectiomizer-extension/commits/main)
[![Commit-aktivitet](https://img.shields.io/github/commit-activity/m/Turtlezztz/lectiomizer-extension?label=commits&style=flat-square)](https://github.com/Turtlezztz/lectiomizer-extension/graphs/commit-activity)

[![Firefox](https://img.shields.io/badge/Firefox-142%2B-FF7139?logo=firefoxbrowser&logoColor=white&style=flat-square)](https://github.com/Turtlezztz/lectiomizer-extension/releases/latest)
[![Chrome Web Store](https://img.shields.io/chrome-web-store/v/bcjodfpidkofibnfmdobgdmgdelekhdc?label=Chrome%20Web%20Store&logo=googlechrome&logoColor=white&color=4285F4&style=flat-square)](https://chromewebstore.google.com/detail/lectiomizer/bcjodfpidkofibnfmdobgdmgdelekhdc)
[![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white&style=flat-square)](https://www.typescriptlang.org/)
[![React 19](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black&style=flat-square)](https://react.dev/)
[![WXT](https://img.shields.io/badge/WXT-67D55E?logo=wxt&logoColor=white&style=flat-square)](https://wxt.dev/)
[![Tailwind CSS 4](https://img.shields.io/badge/Tailwind-4-06B6D4?logo=tailwindcss&logoColor=white&style=flat-square)](https://tailwindcss.com/)
[![Vitest](https://img.shields.io/badge/tests-331%20best%C3%A5et-6E9F18?logo=vitest&logoColor=white&style=flat-square)](tests)

[**Download**](https://github.com/Turtlezztz/lectiomizer-extension/releases/latest) ·
[**Chrome Web Store**](https://chromewebstore.google.com/detail/lectiomizer/bcjodfpidkofibnfmdobgdmgdelekhdc) ·
[Funktioner](#funktioner) ·
[Skærmbilleder](#skærmbilleder) ·
[Privatliv](#privatliv) ·
[Udvikling](#udvikling) ·
[Arkitektur](docs/ARCHITECTURE.md)

<br>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/overview-dark.png">
  <img src="docs/screenshots/overview.png" alt="Lectiomizers overblik med næste lektion, dagens moduler og kommende afleveringer" width="900">
</picture>

<sub>Alle skærmbilleder er taget med opdigtede demodata.</sub>

</div>

---

## Hvorfor Lectiomizer?

Lectiomizer ændrer ikke udseendet på Lectios egne sider. Den åbner sin **egen app** i en fane og henter dit
skema, dine opgaver, beskeder, karakterer og dit fravær fra Lectio med det login, du allerede har. Ingen ny
konto, ingen server imellem, og handlinger (afsendelse, upload, aflevering) sker ved at indsende Lectios egne
formularer.

### Sammenlignet med Lectio og BetterLectio

✅ findes · ➖ delvist, eller Lectios egen side i ny ramme · ❌ findes ikke

| Funktion | Lectio | [BetterLectio](https://betterlectio.dk) | Lectiomizer |
| --- | :---: | :---: | :---: |
| Skema med ændrede og aflyste moduler | ✅ | ✅ | ✅ farver pr. fag, "nu"-linje, sammenlign med en anden, .ics-eksport |
| Opgaver med aflevering og upload | ✅ | ✅ | ✅ |
| Lektier | ✅ | ✅ | ✅ hele teksten, dag for dag, sæt flueben og egne to-dos |
| Beskeder | ✅ | ✅ | ✅ samtaletråde, kladder, skabeloner og fastgjorte tråde |
| Besvar spørgeskemaer | ✅ | ➖ | ✅ med kladde |
| Karakterer med snit | ➖ uden snit | ✅ vægtet snit | ✅ eksamenssnit med og uden bonus, fordeling og "Hvad nu hvis" |
| Fravær og fraværsårsager | ✅ | ✅ | ✅ med fraværsberegner mod din egen grænse |
| Lektionsnoter og materialer | ✅ | ✅ | ✅ |
| Elevfeedback med editor | ✅ | ✅ | ✅ |
| Find elever, lærere, hold og lokaler | ✅ | ✅ | ✅ |
| Tidligere skoleår | ✅ | ➖ | ✅ skema, opgaver, karakterer, fravær og hold |
| Overblik over dagen | ➖ forsiden | ✅ | ✅ næste modul med nedtælling, kort du selv vælger |
| Søgning | ➖ | ✅ `⌘K` | ✅ `⌘K` og genvejene `1`–`6` |
| Mørkt tema | ❌ | ✅ | ✅ |
| På mobil | ➖ | ✅ egne apps til iOS og Android | ➖ mobilvenlig app i browseren |
| Notifikationer om ændringer | ❌ | ✅ i mobilappen | ✅ i browseren, også når fanen er lukket; vælg typer og stilletimer |
| Skemaet i Google Kalender | ❌ | ❌ | ✅ med ét klik, også afleveringsfrister |
| Spørg en assistent om dit skema og dine opgaver | ❌ | ❌ | ✅ med dit eget ChatGPT-abonnement |
| MCP-server til Claude, Cursor m.fl. | ❌ | ❌ | ✅ |
| Ingen server ud over Lectio | – | ❌ konto, indstillinger og profiler ligger hos dem | ✅ |
| Dit Lectio-login bliver i din browser | ✅ | ➖ push i iOS-appen kræver, at dine Lectio-cookies gemmes krypteret på deres server | ✅ |
| Dokumenter | ✅ | ✅ | ❌ kun via Assistenten |
| Profil og indstillinger | ✅ | ✅ | ❌ |
| Eksamener og terminsprøver | ✅ | ✅ | ❌ |
| Studieplan | ✅ | ➖ | ✅ |
| Digitalt studiekort | ✅ | ➖ | ✅ |
| Bøger | ✅ | ➖ | ✅ |
| SPS | ✅ | ➖ | ✅ |
| Dags- og ugeændringer, månedskalender | ✅ | ➖ | ➖ månedskalender kun for opgaver |
| Undervisningsbeskrivelser | ✅ | ➖ | ✅ |

<sub>BetterLectio-kolonnen bygger på deres kildekode ([udvidelsen](https://github.com/jonbng/betterlectio) og
[Android-appen](https://github.com/jonbng/betterlectio-android), november 2026). Ret os gerne med et issue.</sub>

Det, Lectiomizer ikke har endnu, åbner du stadig i Lectio som før.

### Egen app i stedet for et lag oven på Lectio

BetterLectio lægger sig oven på Lectios egne sider: hver side indlæses fra Lectio, skjules, og bliver så tegnet om.
Lectiomizer henter i stedet siderne i baggrunden, læser dataene ud af dem og viser dem i sin egen app. Det giver
nogle fordele:

- **Hurtigere.** Du venter ikke på en hel Lectio-side ved hvert klik. Data caches og genbruges mellem sider, så
  appen kan vise det, den allerede ved, med det samme og opdatere bagefter.
- **Samme design på alle sider.** Hver side er bygget med de samme komponenter, så knapper, lister, farver og
  mørkt tema ser ens ud og opfører sig ens overalt. Når et lag tegner Lectios sider om, bliver resultatet kun så
  ensartet som de sider, der er lavet om: resten (de ➖ i tabellen ovenfor) vises som Lectios egen side i en ny
  ramme, så designet skifter, alt efter hvor du klikker hen.
- **Færre visuelle fejl.** Et lag oven på Lectio skal skjule og omstyle Lectios egen HTML, og den er fuld af
  tabeller, faste bredder og inline-styles, der ikke var lavet til det. I BetterLectio ser man derfor tekst, der
  bliver skåret af eller løber ud over kanten, og elementer, der overlapper. Lectiomizer tegner aldrig Lectios
  HTML. Den viser kun sine egne komponenter, som er bygget til at ombryde lang tekst og tilpasse sig skærmen, så
  layoutet holder, uanset hvordan Lectio har bygget siden.
- **Data fra flere sider på én gang.** Overblikket, lektiesiden og `⌘K`-søgningen samler skema, opgaver, beskeder og
  lektier, som Lectio har spredt ud over mange sider.
- **Virker uden en åben fane.** De samme parsere bruges af notifikationerne, Google Kalender, Assistenten og
  MCP-serveren. Et lag oven på en side kan kun noget, mens den side er åben.
- **Lectio forbliver urørt.** lectio.dk ser ud og opfører sig præcis som før, og du kan altid bruge den ved siden af.
- **Testbart.** Parserne er rene funktioner, der testes mod gemte sider. Ændrer Lectio en side, fejler én parser et
  kendt sted i stedet for at layoutet går i stykker.
- **Alt er lokalt.** Der er ingen Lectiomizer-server. Dine data og dit Lectio-login forlader aldrig din browser,
  heller ikke for at få notifikationer: tjekkene kører i browseren selv. BetterLectio har en server med din konto,
  dine indstillinger og din profil, og for at sende push-beskeder til iOS-appen gemmer den dine Lectio-cookies
  krypteret der, når du har sagt ja til det.

Ulempen er, at hver Lectio-side skal bygges om, før den findes i appen. Et lag oven på Lectio viser alle sider
fra første dag, også dem, der ikke er lavet om endnu.


## Installation

| Browser | Sådan gør du |
| --- | --- |
| <img src="https://img.shields.io/badge/-Firefox-FF7139?logo=firefoxbrowser&logoColor=white&style=flat-square" alt="Firefox"> | Hent `.xpi`-filen fra [seneste udgivelse](https://github.com/Turtlezztz/lectiomizer-extension/releases/latest), og åbn den i Firefox. Den er signeret af Mozilla og opdaterer sig selv. |
| <img src="https://img.shields.io/badge/-Chrome-4285F4?logo=googlechrome&logoColor=white&style=flat-square" alt="Chrome"> | Installér fra [Chrome Web Store](https://chromewebstore.google.com/detail/lectiomizer/bcjodfpidkofibnfmdobgdmgdelekhdc) med ét klik, eller hent `.zip`-filen fra [seneste udgivelse](https://github.com/Turtlezztz/lectiomizer-extension/releases/latest) og indlæs den upakket. |

> [!NOTE]
> Versionen i Chrome Web Store er altid bagud i forhold til GitHub Releases, fordi Googles gennemgang af hver
> opdatering tager lang tid. Vil du have den nyeste version med det samme, så hent den fra GitHub Releases.

**Kom i gang:** klik på knappen i værktøjslinjen, vælg din skole, og log ind på Lectio i den fane, der åbner.
Du kommer automatisk tilbage til appen bagefter.

## Funktioner

| | Funktion | Hvad den gør |
| --- | --- | --- |
| 🏠 | **Overblik** | Det nuværende eller næste modul med nedtælling, dagens moduler, kommende afleveringer, de nyeste beskeder og aktuelt. **I aften** samler lektier og frister til næste skoledag med flueben; egne nedtællinger (fx SOP) vises som chips. **Tilpas** vælger og ordner kortene. |
| 📅 | **Skema** | En ugekalender med farver pr. fag, ændrede og aflyste moduler, en levende "nu"-linje, mellemtimer og elevtid pr. dag. Under **⋯**: sammenlign med en elev eller lærer, skjul hold, eksportér til kalender (.ics) og udskriv. På mobil vises en dagsoversigt. |
| 📝 | **Opgaver** | Kommende, manglende og afleverede opgaver som liste eller månedskalender, med aflevering, upload og grupper på opgavesiden. En frist kan fastgøres som nedtælling på overblikket. |
| 📚 | **Lektier** | Alle kommende moduler med lektier samlet på én side, dag for dag, med hele lektieteksten og modulets note. Sæt flueben, når du er færdig, og tilføj dine egne to-dos. |
| 🗺️ | **Studieplan** | Hvad hvert hold arbejder med lige nu, en tidslinje over årets forløb og en side pr. forløb med beskrivelse, skriftligt arbejde og alle moduler med lektier og materialer. |
| 📄 | **Undervisningsbeskrivelser** | Fag for fag: stamoplysninger og hvert gennemført forløb med indhold og omfang. |
| 🪪 | **Studiekort**, **Bøger** og **SPS** | Det digitale studiekort med billede, QR-kode og et levende ur; dine boglån med afleveringsfrist; dine SPS-indstillinger og registreringer. |
| ✉️ | **Beskeder** | En indbakke som i et mailprogram, med samtaletråde, svar og nye beskeder. Kladder gemmes lokalt, faste tekster ligger som skabeloner, og vigtige tråde kan fastgøres øverst. |
| 📋 | **Spørgeskemaer** | Besvar spørgeskemaer (ét valg, flere valg og fritekst), gem en kladde eller aflever. Skjul dem, du ikke vil svare på, eller vis kun dem fra lærere. |
| 🎓 | **Karakterer** | Standpunkter, årskarakterer, eksamenssnit med og uden bonus, en fordeling og udviklingen pr. fag. **Hvad nu hvis** prøver andre karakterer af og regner ud, hvad der skal til for et mål-snit. |
| 🩺 | **Fravær** og **Lektion** | En fraværsberegner (hvor mange moduler du kan misse før din grænse), manglende årsager, som kan angives direkte (flere ad gangen) uden at åbne Lectio, og registreringer; lektionsnoter, lektier og materialer for hvert modul. |
| 🗓️ | **Skoleår** | Skift til et tidligere skoleår og se dets skema, opgaver, karakterer, fravær, dokumenter og hold. |
| 🏫 | **Skolen** | Find elever, lærere, hold og lokaler og se deres skema; stjernemarkér favoritter. Hvert hold viser sit ugeskema, lærere og elever og **Eksamenslæsning**: årets noter, lektier og filer samlet, søgbart og som én zip. Giv fagene dine egne navne, farver og links. |
| 💬 | **Elevfeedback** | Læs feedback fra lærer og klassekammerater, og skriv dit eget svar i en fuld editor med formatering, tabeller, billeder og filer. |
| 🔔 | **Notifikationer** | Tjekker Lectio i baggrunden (som standard hver time, ned til hvert 3. minut) og giver besked om ændrede, aflyste og genoprettede moduler, lokaleændringer, lektier til næste skoledag, nye beskeder og opgaver, frister (24 og 2 timer før), nye karakterer og nyt fravær – og, hvis du vil, "Din dag" hver morgen. Vælg typerne selv og sæt stilletimer. Knappen i værktøjslinjen viser næste modul og nyt. |
| ✨ | **Assistent** <sub>valgfri</sub> | Spørg om dit skema, dine opgaver, beskeder, karakterer og fravær. Svarer med dit eget ChatGPT-abonnement og kan kun læse. |
| 🔌 | **MCP-server** <sub>valgfri</sub> | De samme skrivebeskyttede Lectio-værktøjer i Claude, Cursor eller en anden MCP-klient. |
| 📆 | **Google Kalender** <sub>valgfri</sub> | Forbind med ét klik, så kopieres dit skema til en separat "Lectio"-kalender, der holdes opdateret. |
| ⌨️ | **Tastatur** | `⌘K` / `Ctrl+K`-søgning og genvejene `1`–`6`. |
| 🎨 | **Udseende** | Lyst eller mørkt tema, accentfarve, normal eller kompakt tæthed og startside. |
| 🎉 | **Lectio Wrapped** | Dit skoleår i tal, også som billede. |
| 📴 | **Offline** | Kan Lectio ikke nås, viser appen det, den sidst hentede, med en diskret bjælke øverst. |

## Skærmbilleder

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/schedule.png" alt="Ugeskema med ændrede og aflyste moduler"><p align="center"><b>Skema</b>: ændrede og aflyste moduler</p></td>
    <td width="50%"><img src="docs/screenshots/messages.png" alt="Beskeder vist som samtaletråd"><p align="center"><b>Beskeder</b>: samtaletråde og svar</p></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/assignments.png" alt="Opgaver delt op i manglende og afleverede"><p align="center"><b>Opgaver</b>: manglende og afleverede</p></td>
    <td><img src="docs/screenshots/grades.png" alt="Karakterer med eksamenssnit og fordeling"><p align="center"><b>Karakterer</b>: snit og fordeling</p></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/homework.png" alt="Lektier dag for dag"><p align="center"><b>Lektier</b>: hele teksten, dag for dag</p></td>
    <td><img src="docs/screenshots/search.png" alt="Søgning med Cmd+K"><p align="center"><b>Søgning</b>: <code>⌘K</code> overalt</p></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/overview-dark.png" alt="Overblik i mørkt tema"><p align="center"><b>Mørkt tema</b></p></td>
    <td><img src="docs/screenshots/schedule-dark.png" alt="Skema i mørkt tema"><p align="center"><b>Skema i mørkt tema</b></p></td>
  </tr>
</table>

<details>
<summary><b>📱 På mobil</b></summary>
<br>
<p align="center">
  <img src="docs/screenshots/mobile-overview.png" alt="Overblik på mobil" width="280">
  &nbsp;&nbsp;
  <img src="docs/screenshots/mobile-schedule.png" alt="Dagsskema på mobil" width="280">
</p>
</details>

## Privatliv

Intet sendes andre steder hen end til:

- **lectio.dk**, med dit eksisterende login;
- **Google Kalender**, kun når du har forbundet den;
- **OpenAI**, kun når du spørger Assistenten om noget;
- **en lokal MCP-klient** på `127.0.0.1`, kun når du slår den til;
- **Lectiomizers egen server**, kun til lærerbedømmelser og først når du giver browseren lov. Den gemmer kun
  koder og stemmer, ingen navne eller IP-adresser.

Lectiomizer har ingen analyse. Læs mere i [privatlivspolitikken](PRIVACY.md) og
[vilkårene](TERMS.md).

## Sådan virker det

```mermaid
flowchart LR
  subgraph Browser
    App["App-fane<br/>(React)"]
    BG["Baggrund<br/>tjek · notifikationer"]
  end
  Lectio[("lectio.dk")]
  App -- "dine cookies" --> Lectio
  BG -- "tjek hver time" --> Lectio
  BG -. "valgfri" .-> GCal["Google Kalender"]
  App -. "valgfri" .-> OpenAI["ChatGPT"]
  MCP["MCP-server<br/>127.0.0.1"] -. "værktøjskald" .-> BG
  Client["Claude / Cursor"] --> MCP
```

Appen henter Lectio-sider med din session, fortolker dem med rene parsere (`src/lib/lectio/readers/`) og viser
dem i sin egen brugerflade. Se [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for detaljerne.

<details>
<summary><b>🔔 Notifikationer</b></summary>

Tjekkene kører i baggrunden, mens browseren er åben, også når Lectiomizer-fanen er
lukket. I Chrome bliver siderne fortolket i et offscreen-dokument; i Firefox i
baggrundssiden. Det første tjek gemmer et stille udgangspunkt; derefter meldes
kun ændringer. Moduler, der er overstået, og opgaver, der allerede er afleveret
eller har passeret fristen, giver ingen besked. Historikken (de seneste 100
notifikationer fra de sidste 90 dage) og øjebliksbillederne gemmes lokalt for
hver elev. Hvis din Lectio-session udløber, viser klokken en "log ind"-besked,
og tjekkene fortsætter, når du har logget ind igen.

Under **Indstillinger → Notifikationer → Vælg typer** slår du de enkelte typer til og fra (karakterer og
fravær hentes kun, når de er slået til), og **Stilletimer** holder systemnotifikationerne tilbage om natten;
de ligger stadig under klokken i appen.

</details>

<details>
<summary><b>📆 Google Kalender</b></summary>

Gå til **Indstillinger → Google Kalender**, tryk på **Forbind Google Kalender**, og log ind med din
Google-konto. Det er det hele: Lectiomizer har sit eget OAuth-klient-id indbygget, så du skal ikke oprette
noget i Google Cloud. I Firefox åbner login i en almindelig fane.

Dit skema kopieres til en separat "Lectio"-kalender, hvor ændrede moduler bliver grønne, aflyste røde, og
lektier og noter kommer med i beskrivelsen. Kalenderen opdateres ved hvert tjek af Lectio, og du vælger selv,
hvor mange uger frem den skal dække.

Lectiomizer kan kun se og ændre den kalender, den selv opretter. Google-tokenet
gemmes kun i sessionslageret. **Afbryd** tilbagekalder det; "Lectio"-kalenderen
bliver liggende i Google og genbruges, hvis du forbinder igen.

<sub>Udviklere kan bruge deres eget klient-id med `WXT_GOOGLE_CLIENT_ID=…` i `.env`.</sub>

</details>

<details>
<summary><b>✨ Assistent</b></summary>

Åbn **Assistent** i sidebjælken (eller tryk `0`), og vælg **Fortsæt med ChatGPT**. Lectiomizer beder om
tilladelse til at kontakte OpenAI og åbner derefter ChatGPT's login. Svarene bruger dit eget ChatGPT-abonnement;
der skal ingen API-nøgle til. Hvis login-fanen ender på en `127.0.0.1`-side, der ikke kan nås, så indsæt
adressen i feltet under knappen.

Assistenten læser Lectio med særlige, skrivebeskyttede værktøjer (se `src/lib/agent/tool-specs.js`):
`get_overview`, `get_schedule`, `list_assignments`, `get_assignment`, `get_lesson`, `list_messages`,
`read_message`, `get_grades`, `get_absence`, `read_document` og, som nødløsning, `read_page`.
Samtaler gemmes i browseren uden indholdet af det, der blev læst.

</details>

<details>
<summary><b>🔌 MCP-server</b></summary>

`mcp/server.mjs` gør de samme værktøjer tilgængelige for MCP-klienter (Claude Desktop, Claude Code, Cursor, …).
Browseren holder Lectio-sessionen: serveren lytter på `127.0.0.1:47123`, og udvidelsen spørger den om
værktøjskald, så serveren aldrig ser en adgangskode eller cookie. Kræver Node 18+ og har ingen afhængigheder.

1. I Lectiomizer: **Indstillinger → MCP-server → Tillad MCP-klienter**. Kopiér den nøgle, der vises.
2. Tilføj serveren til din klient med nøglen i `LECTIOMIZER_TOKEN`:

   ```bash
   claude mcp add lectio -e LECTIOMIZER_TOKEN=lx_… -- node /sti/til/lectiomizer/mcp/server.mjs
   ```

   ```json
   { "mcpServers": { "lectio": { "command": "node", "args": ["/sti/til/lectiomizer/mcp/server.mjs"], "env": { "LECTIOMIZER_TOKEN": "lx_…" } } } }
   ```

Browseren skal være åben med Lectiomizer installeret og logget ind på Lectio. Udvidelsen leder efter
serveren én gang i minuttet og med det samme, mens der er forbindelse. Flere klienter kan køre hver deres
kopi på samme tid: den første får porten, og de andre sender videre til den. Sæt `LECTIOMIZER_PORT` (og den
samme port i Indstillinger), hvis 47123 er optaget.

</details>

## Udvikling

**Krav:** Node 18+ og npm.

```bash
npm install
npm run dev:app        # appen på http://localhost:5199 med data fra fixtures/ (intet login nødvendigt)
node scripts/gen-fixtures.mjs   # (gen)opret syntetiske fixture-sider
npm run dev            # WXT-udviklingstilstand i Chrome (hot reload)
npm run dev:firefox    # WXT-udviklingstilstand i Firefox
npm test               # vitest
npm run typecheck
```

### Byg og installér

```bash
npm run build           # Chrome  → .output/chrome-mv3
npm run build:firefox   # Firefox → .output/firefox-mv2
npm run zip / zip:firefox
```

- **Chrome**: `chrome://extensions` → slå Udviklertilstand til → *Indlæs upakket* → `.output/chrome-mv3`.
- **Firefox**: `about:debugging#/runtime/this-firefox` → *Indlæs midlertidig tilføjelse* → `.output/firefox-mv2/manifest.json`.

<details>
<summary><b>🚀 Udgivelse</b></summary>

Udgivelser bygges lokalt og offentliggøres på [GitHub Releases](https://github.com/Turtlezztz/lectiomizer-extension/releases).
Elever henter Firefox- og Chrome-versionen derfra; Chrome-versionen ligger også i [Chrome Web Store](https://chromewebstore.google.com/detail/lectiomizer/bcjodfpidkofibnfmdobgdmgdelekhdc).

1. Læg dine API-nøgler til addons.mozilla.org ([hent dem her](https://addons.mozilla.org/developers/addon/api/key/)) i `.env`:
   `AMO_JWT_ISSUER=user:…` og `AMO_JWT_SECRET=…`.
   For også at kunne uploade til Chrome Web Store: opret en servicekonto i Google Cloud, tilføj dens e-mail under
   **Konto → Servicekonti** i [Developer Dashboard](https://chrome.google.com/webstore/devconsole), og læg
   `CHROME_PUBLISHER_ID=…` og `CHROME_SERVICE_ACCOUNT_KEY_FILE=sti/til/nøgle.json` i `.env`.
2. Hæv `version` i `package.json`, commit det (`Release x.y.z`), og kør så:

```bash
npm run release              # typecheck, test, byg, signér Firefox, tag vX.Y.Z, udgiv
npm run release -- --draft   # gem udgivelsen som kladde, så du kan rette noterne først
npm run release -- --xpi signed.xpi   # brug en XPI, du allerede har signeret, i stedet for at signere igen
npm run release -- --chrome-store    # upload også til Chrome Web Store og send til gennemgang
```

Firefox-versionen signeres på AMO som en *unlisted* (selvdistribueret) version, fordi Firefox kun installerer
signerede tilføjelser. Udgivelsen får den signerede `.xpi`, Chrome-`.zip`'en, kildekode-zip'en og `updates.json`,
som Firefox-manifestets `update_url` læser, så installerede kopier opdaterer sig selv.

Med `--chrome-store` uploades Chrome-`.zip`'en til sidst til Chrome Web Store og sendes til gennemgang (API v2). Fejler det, er
GitHub-udgivelsen allerede ude, og scriptet viser, hvordan du prøver igen.

</details>

### Projektstruktur

```
src/
  entrypoints/   app-siden, baggrunden og (Chrome) offscreen-dokumentet
  app/           skal: routes, sidebjælke, søgning, onboarding
  features/      én mappe pr. side (Overblik, Skema, Opgaver, …)
  lib/lectio/    fetch, postbacks og rene parsere af Lectio-sider
  lib/sync/      baggrundstjek, notifikationer og Google Kalender
  lib/agent/     Assistenten og MCP-broen
mcp/             den lokale MCP-server (ingen afhængigheder)
tests/           vitest
```

## Licens

Lectiomizer er udgivet under [Sustainable Use License 1.0](LICENSE.md). Du må lave din egen fork,
ændre koden og bruge den privat, til ikke-kommercielle formål eller internt i din virksomhed.

Du må kun dele Lectiomizer og forks gratis og til ikke-kommercielle formål. Du må hverken sælge
koden, sælge en fork eller tage betaling for adgang til dem uden særskilt tilladelse.

Når du deler koden, skal du vedlægge licensen og bevare ophavsrets- og licensoplysningerne.
Har du ændret koden, skal det fremgå tydeligt af din version.

## Stjernehistorik

<a href="https://star-history.com/#Turtlezztz/lectiomizer-extension&Date">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=Turtlezztz/lectiomizer-extension&type=Date&theme=dark">
    <img alt="Stjernehistorik" src="https://api.star-history.com/svg?repos=Turtlezztz/lectiomizer-extension&type=Date" width="600">
  </picture>
</a>

---

<div align="center">
<sub>Lectiomizer er et uafhængigt projekt og er ikke tilknyttet eller godkendt af Lectio eller Macom.</sub>
</div>
