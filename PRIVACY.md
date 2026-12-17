# Privatlivsnoter for Lectiomizer Personal

*Teknisk beskrivelse af udviklingsversionen, 17. december 2026.*

Denne uofficielle personlige fork henter dine egne Lectio-sider med din eksisterende session. Den oprindelige tjenestes politik og oplysninger om dens dataansvarlige er bevaret i [upstream-arkivet](docs/upstream/PRIVACY-2026-12-02.md). Den arkiverede politik angiver ikke automatisk den dataansvarlige for en ny installation eller tjeneste. Før offentlig distribution skal den ansvarlige for en konkret drift gennemgå og offentliggøre sine egne kontakt- og privatlivsoplysninger.

## Lokale data

Appen kan gemme indstillinger, en lokal skole- og elevbinding, udvalgte sider til offlinevisning, notifikationshistorik, kladder, favoritter, egne to-dos og data fra valgfrie integrationer. Det kan omfatte følsomme skoleoplysninger. Offlinekopier og personlige data er knyttet til den bekræftede elev. Gamle poster uden en bekræftet ejer tilknyttes ikke automatisk.

Browserudvidelsen bruger browserens udvidelseslager. Telefonappen bruger lokale præferencer og filer via den native lagringskode. Lageret kan også indeholde integrationsnøgler og tokens. En gemt AI-API-nøgle er ikke krypteret i browserens udvidelseslager. Lagerets beskyttelse afhænger af platformen. Brug en separat browserprofil til en anden elev, og beskyt adgang til enheden.

## Kommunikation

| Tjeneste | Hvad kan blive sendt |
| --- | --- |
| GitHub | Appens dialog med udgivelsesnoter kan hente den oprindelige udgivers offentlige udgivelsesnoter fra GitHub. |
| Lectio | Forespørgsler med din eksisterende session og de formularer eller filer, du vælger at sende. |
| Google Kalender | Skemaoplysninger og eventuelle frister, når du forbinder og synkroniserer kalenderen. |
| Kalenderlink | Et valgt kalendersnapshot sendes til den konfigurerede tjeneste. Linket giver læseadgang til alle med linket. Tjenesten krypterer lagrede data og kan dekryptere dem ved hentning. |
| Assistent | Dine spørgsmål, samtalehistorik, valgte billeder og relevante data læst fra Lectio kan sendes til OpenAI eller en valgt understøttet AI-udbyder. Kontrollér udbyderens vilkår før brug. |
| Lokal MCP | En parret klient kan læse Lectio-data via den lokale bro. Klientens egen behandling afhænger af dens opsætning. |
| Bøger og Studienet | Forespørgsler til relevante bogtjenester, videoindhold eller Studienet kan ske, når du åbner eller bruger de pågældende funktioner. |
| Bedømmelser | Hvis funktionen og tilladelsen er aktiveret, sendes skole-, elev- og lærer- eller lokale-id samt en eventuel stemme til den konfigurerede tjeneste. |

Tjenesten til bedømmelser og kalenderlinks peger i kildekoden på `lectiomizer.turtlezz.dk`. Dette er upstream-konfigurationen. Forken driver ikke selv domænet. Tjenestens behandling og kontaktoplysninger skal kontrolleres hos dens operatør. Lagring af en stemme bruger pseudonyme koder, ikke en garanti om anonymitet. Se [servervejledningen](server/README.md) og [den historiske vurdering](docs/laererbedoemmelser-afvejning.md).

Et installationskald kan sende en tælleforespørgsel uden skoledata, når en klientnøgle er konfigureret, og browserens tilladelse tillader det. Browserens tilladelsesdialoger og de enkelte funktioners indstillinger styrer adgangen. Udgående links og indlejrede medier kan også åbne tredjepartstjenester.

## Dine valg

Slå integrationer fra i indstillingerne, hvis du ikke vil bruge dem. Kontrollér, om en ekstern kalender eller konto skal slettes eller afkobles særskilt. Et lækket kalenderlink bør fornyes. En mislykket sletning kan kræve et nyt forsøg fra den oprindelige installation.

Gæstevisningen i Chromium holder de viste data i hukommelsen. Luk alle inkognitovinduer eller log ud af Lectio, når du er færdig. Se [kontobinding](docs/PERSONAL_HARDENING.md) for begrænsninger.
