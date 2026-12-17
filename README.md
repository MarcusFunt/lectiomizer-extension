<div align="center">
<img src="docs/logo.svg" alt="Lectiomizer Personal" width="104" height="104">

# Lectiomizer Personal

**Dit Lectio-overblik i en blå og turkis arbejdsflade.**

En uofficiel, personlig fork af [Lectiomizer](https://github.com/Turtlezztz/lectiomizer-extension), baseret på upstream 2.4.6.
</div>

> **Udviklingsversion.** Brug officiel Lectio til frister og afleveringer. Ved eksamen bruges den portal, skolen angiver. De automatiske tests bruger syntetiske data. En godkendt, ikke-bedømt aflevering på en rigtig konto og validering på fysiske telefoner mangler. Projektet er ikke klar til offentlig udgivelse eller daglig brug som erstatning for Lectio.

![Overblik i den blå og turkise brugerflade med demodata](docs/screenshots/overview.png)

## Hvad er det?

Lectiomizer Personal åbner sin egen appfane og læser de Lectio-sider, du allerede har adgang til, med din eksisterende session. Lectio-siderne forbliver tilgængelige. Denne fork er uafhængig af Lectio, Macom, skoler og den oprindelige udvikler. Ophav og licens fremgår af [LICENSE.md](LICENSE.md).

| Område | Funktioner |
| --- | --- |
| Overblik | Næste lektion med tidspunkt, lokale og lærer, dagens moduler, kommende opgaver og lektier samt kort, du kan tilpasse. |
| Skema | Uge- og dagsvisning, ændringer og aflysninger, sammenligning, private aftaler og eksport til kalenderfil. |
| Opgaver og lektier | Lister og kalender, frister, lektietjek og egne to-dos. Direkte aflevering har begrænsninger og skal kontrolleres i officiel Lectio. |
| Beskeder og feedback | Samtaler, lokale kladder, vedhæftninger og redigering, hvor Lectio tillader det. |
| Karakterer og fravær | Snit, beregninger og scenarier, fraværsoversigt og registrering af årsager. |
| Skolen | Elever, lærere, hold, grupper, lokaler, studieplan, undervisningsbeskrivelser, bøger, SPS og studiekort. |
| Andre værktøjer | Spørgeskemaer, dokumenter, søgning, notifikationer, Lectio Wrapped og valgfri assistent og kalenderintegrationer. |

## Lokal installation

Du skal bruge Node.js 24.15.0 og npm for at følge CI-opsætningen.

```sh
npm ci
npm ci --prefix server
npm run build
npm run build:firefox
```

- **Chrome og Chromium:** Åbn udvidelsessiden, slå udviklertilstand til, og indlæs `.output/chrome-mv3` som udpakket udvidelse.
- **Firefox:** Åbn `about:debugging` → **Denne Firefox** → **Indlæs midlertidig tilføjelse**, og vælg `.output/firefox-mv2/manifest.json`. En midlertidig installation forsvinder, når Firefox lukkes.
- Vælg derefter skole i udvidelsen, og log ind på Lectio. Brug en separat browserprofil til en anden elev.

Der er ingen personlig butikspublicering eller automatisk opdateringskanal her. Links til originale udgivelser og butikker tilhører [upstream](https://github.com/Turtlezztz/lectiomizer-extension). `npm run release` er deaktiveret i denne fork.

## Privat brug og sessioner

Den almindelige installation bindes til én bekræftet skole og elev. En anden elev skal bruge en anden browserprofil. Gamle data uden en bekræftet ejer tilknyttes ikke automatisk. Ved en midlertidig sessionskontrol bevares den viste redigering, hvor siden understøtter det. En bekræftet ændring af elev låser den tidligere visning.

Chrome har en særskilt læsevisning til gæster i inkognitotilstand for skema, lektier og opgaver. Giv adgang til inkognito i browserens udvidelsesindstillinger, hvis den kræves. Luk alle inkognitovinduer, eller log ud af Lectio, når du er færdig. Firefox og de native apps har ikke denne gæstevisning.

Valgfrie funktioner kan kontakte Google, OpenAI eller en anden valgt AI-udbyder, bogtjenester, Studienet og den konfigurerede bedømmelses- og kalenderlinktjeneste. Nogle funktioner kræver browserens tilladelse. Se [privatlivsnoterne](PRIVACY.md) før brug. Denne fork driver ikke automatisk de upstream-tjenester, som dens konfiguration henviser til.

## Telefon og udvikling

```sh
npm run dev:app
npm run dev:mobile
npm run build:mobile
npm run sync:mobile
```

Forhåndsvisningerne åbner syntetiske data på henholdsvis `127.0.0.1:5199` og `127.0.0.1:5198`. `sync:mobile` bygger webindholdet og kopierer det til Android- og iOS-projekterne. Native builds kræver de relevante SDK'er og platformsværktøjer. Android og iOS er kildeprojekter, og deres reelle login- og afleveringsforløb er endnu ikke valideret på enheder. Den indbyggede app henter ikke baggrundsdata, når den er lukket.

## Kontrol

```sh
npm run typecheck
npm test
npm --prefix server run typecheck
npm --prefix server test
npm --prefix server run build
npm run build
npm run build:firefox
npm run build:mobile
node scripts/verify-personal-builds.mjs
```

GitHub Actions kører kontrollen på Windows og Linux. Linux kører også Chromium-tests med syntetisk Lectio. Se [verifikationsguiden](docs/VERIFICATION.md) for ekstra kontroller og begrænsninger.

## Skærmbilleder

Alle billeder bruger opdigtede demodata fra den lokale forhåndsvisning.

| Skema | Opgaver |
| --- | --- |
| ![Ugeskema](docs/screenshots/schedule.png) | ![Opgaver](docs/screenshots/assignments.png) |
| Beskeder | Lektier |
| ![Beskeder](docs/screenshots/messages.png) | ![Lektier](docs/screenshots/homework.png) |
| Karakterer | Søgning |
| ![Karakterer](docs/screenshots/grades.png) | ![Søgning](docs/screenshots/search.png) |
| ![Mørkt overblik](docs/screenshots/overview-dark.png) | ![Mørkt skema](docs/screenshots/schedule-dark.png) |

<p>
<img src="docs/screenshots/mobile-overview.png" alt="Overblik i mobilforhåndsvisningen" width="280">
<img src="docs/screenshots/mobile-schedule.png" alt="Skema i mobilforhåndsvisningen" width="280">
</p>

## Dokumentation

- [Arkitektur og dataflow](docs/ARCHITECTURE.md)
- [Design og farver](DESIGN.md) · [Blå og turkis](docs/BLUE_TEAL_DESIGN.md)
- [Animationer og UX-forskning](docs/MOTION_AND_UX_RESEARCH.md)
- [Kontobinding og begrænsninger](docs/PERSONAL_HARDENING.md) · [Afleveringer](docs/SUBMISSION_RELIABILITY.md)
- [Privatliv](PRIVACY.md) · [Vilkår](TERMS.md) · [Ændringer](CHANGELOG.md)
- [Dokumentationsoversigt](docs/README.md)
