# Privatlivspolitik for Lectiomizer

*Senest opdateret: 2. december 2026*

Lectiomizer er en browserudvidelse til Chrome og Firefox, der giver elever en ny og hurtigere brugerflade
til Lectio. Denne politik beskriver, hvilke oplysninger udvidelsen læser, hvor de gemmes, og hvornår de sendes
videre. Er du lærer, så se [Til lærere](#til-lærere).

## Dataansvarlig

Lectiomizer udvikles og drives af Oscar Vejgaard som privatperson. Han er dataansvarlig for de oplysninger,
Lectiomizers egen server behandler (lærerbedømmelser og kalenderlinks). Kontakt: [ov@turtlezz.dk](mailto:ov@turtlezz.dk).

Alt andet, som udvidelsen læser og gemmer, bliver i din egen browser og når aldrig os.

## Kort fortalt

- **Vi modtager ingen data om dig.** Der er to undtagelser. Ved lærerbedømmelser, når du har givet browseren lov
  til dem, modtager vores server tre id-numre, som den straks laver om til koder, og gemmer kun koderne og din
  stemme (se [Lærerbedømmelser](#lærerbedømmelser)). Slår du kalenderlinket til, gemmer serveren dit skema
  krypteret med en nøgle, som kun står i dit link (se [Kalenderlink](#kalenderlink-valgfrit)). Vi kan ikke se,
  hvad du laver i udvidelsen.
- **Ingen analyse, sporing eller reklamer.** Der er ingen crash-rapportering eller tredjepartssporing. Den
  eneste statistik er et samlet tal for, hvor mange gange udvidelsen er blevet installeret. Det tal indeholder
  intet om dig (se [Optælling af installationer](#optælling-af-installationer)).
- **Alt gemmes lokalt i din browser.** Data forlader kun din computer, hvis du selv slår en funktion til, der
  kræver det (Google Kalender, kalenderlinket, Assistenten, MCP-serveren eller lærerbedømmelser). I så fald
  sendes de direkte fra din browser til den tjeneste, du har valgt.
- **Vi sælger eller deler aldrig data**, og de bruges ikke til andet end de funktioner, du bruger.

## Hvad Lectiomizer læser fra Lectio

Lectiomizer bruger din egen, eksisterende Lectio-session i browseren. Udvidelsen ser aldrig dit brugernavn,
din adgangskode eller dit UniLogin, og den læser eller gemmer ikke dine cookies.

For at vise dig dine sider henter udvidelsen de samme sider fra `lectio.dk`, som du selv kan åbne, bl.a.:

- skema og lektioner (tidspunkt, hold, lærer, lokale, lektier og noter)
- opgaver og afleveringer
- beskeder
- karakterer og fravær
- dokumenter og din skoles navn og nummer

Oplysningerne vises i udvidelsen. Det meste bliver ikke gemt, men en kopi af dine mest brugte sider gemmes
til offline-visning. Det og de øvrige undtagelser står i næste afsnit.

## Hvad der gemmes i din browser

Lectiomizer gemmer følgende i browserens lager til udvidelser (`storage.local`):

| Data | Formål |
| --- | --- |
| Indstillinger (valgt skole, tema, fagfarver, sidebjælke) | Huske dine valg |
| Seneste kendte skema, beskeder og opgaver samt notifikationer fra de sidste 90 dage | Finde ændringer og aflysninger og give dig besked om nye beskeder og opgaver |
| Indstillinger for Google Kalender (forbundet ja/nej, din Google-e-mail, kalender-id, evt. dit eget OAuth-klient-id) | Synkronisere skemaet og forny login i baggrunden |
| Kalenderlinket (slået til/fra, linkets hemmelige kode og koden til at ændre det) | Opdatere kalenderen på serveren og vise dig linket |
| ChatGPT-login (klient-id, konto-id, e-mail, id-token og refresh-token) | Holde dig logget ind i Assistenten |
| Assistent-samtaler (højst de 30 seneste) | Vise dine tidligere samtaler. Der gemmes kun det, du og assistenten skrev, og *hvilke* Lectio-sider der blev læst, ikke deres indhold |
| MCP-indstillinger (slået til/fra, port og parringsnøgle) | Forbinde til din lokale MCP-server |
| En kopi af dine egne mest brugte Lectio-sider: forside, skema, lektier, opgaver og afleveringer, aktiviteter, fravær og karakterer (højst 30 sider, kun for den elev, der senest var logget ind) | Vise siden fra den seneste kopi, når Lectio ikke kan nås |
| Hvilket profilbillede der hører til hvilken elev eller lærer på din skole (højst 7 dage) | Vise billeder på elev- og lærersiderne uden at hente alle klasselister igen |

Selve profilbillederne (Lectios billede på 180×240 pixels) gemmes i udvidelsens egen cache (Cache Storage) i
højst 7 dage, så de ikke skal hentes fra Lectio igen hver time. Det er kun billeder, du selv har fået vist, og
de bliver aldrig sendt nogen steder hen.

Kortlivede adgangstokens til Google og ChatGPT gemmes kun i sessionslageret (`storage.session`). Det bliver
tømt, når browseren lukkes.

Alt dette bliver på din computer. Det slettes, når du afinstallerer udvidelsen. Samtaler kan du slette i
Assistenten, og forbindelser kan du afbryde i **Indstillinger**.

## Når data sendes til andre tjenester

Data sendes kun til følgende tjenester, og kun når du selv bruger funktionen.

### Google Kalender (valgfrit)

Når du forbinder Google Kalender, logger du ind direkte hos Google. Lectiomizer beder kun om to tilladelser:

- `calendar.app.created`, så udvidelsen kun kan se og ændre den kalender, den selv opretter ("Lectio"). Den
  kan ikke se dine andre kalendere.
- `email`, så udvidelsen kan vise, hvilken konto der er forbundet, og forny login uden at spørge igen.

Lektionerne i dit skema sendes til Google og gemmes i din "Lectio"-kalender. Det gælder tidspunkt, titel,
hold, lærer, lokale, lektier og noter samt om lektionen er ændret eller aflyst. Slår du
**Afleveringsfrister** til, sendes også dine opgaver, der ikke er afleveret endnu: titel, frist,
opgavebeskrivelse og link til opgaven i Lectio.

Synkroniseringen kører i baggrunden ved hvert tjek af Lectio, også når Lectiomizer ikke er åben, så længe
browseren kører. Hvor tit, vælger du selv under **Indstillinger → Notifikationer** (fra hvert 3. minut til én
gang om dagen; som standard én gang i timen). Du kan også trykke på **Synkronisér nu**. Når du trykker på
**Afbryd**, tilbagekaldes adgangen hos Google. Selve kalenderen bliver liggende i din Google-konto, indtil du
sletter den.

Lectiomizers brug af oplysninger fra Google API'er overholder
[Google API Services User Data Policy](https://developers.google.com/terms/api-services-user-data-policy),
herunder kravene om begrænset brug (Limited Use). Data fra Google bruges kun til at vise og synkronisere din
kalender. De overføres ikke til andre, bruges ikke til reklamer og læses ikke af mennesker.

Googles behandling af dine data er omfattet af [Googles privatlivspolitik](https://policies.google.com/privacy).

### Kalenderlink (valgfrit)

Til kalendere uden en åben adgang som Google Kalenders (fx Proton Kalender, Apple Kalender og Outlook) kan du
under **Indstillinger → Kalender** slå et kalenderlink til. Din kalender abonnerer på linket og henter selv
skemaet fra Lectiomizers server (`lectiomizer.turtlezz.dk`).

**Hvad der sendes:** Ved hvert tjek af Lectio, hvor skemaet har ændret sig (og ellers én gang i døgnet), sender
udvidelsen en kalenderfil (.ics) med de valgte ugers moduler til serveren: tidspunkt, hold, titel, lærere,
lokaler, status (ændret/aflyst), lektier og noter og link til modulet i Lectio. Har du slået
**Afleveringsfrister** til, kommer dine opgaver, der ikke er afleveret endnu, også med: titel, hold, frist og
link. Der sendes ikke dit navn, dit elev-id eller andet fra Lectio.

**Hvordan det gemmes:** Linket indeholder en tilfældig, hemmelig kode, som kun din browser og din kalender
kender. Serveren laver koden om til et id og en krypteringsnøgle, krypterer kalenderen (AES-GCM) og gemmer kun
den krypterede kalender under id'et sammen med datoen for sidste opdatering. Selve koden gemmes aldrig på
serveren. Når din kalender henter linket, dekrypteres kalenderen og sendes tilbage. Uden linket kan hverken vi
eller andre med adgang til databasen læse kalenderen eller se, hvem den tilhører. Udvidelsen har desuden en
anden hemmelig kode, som skal til for at ændre eller slette kalenderen, så linket alene kan kun læse.

**Hvem kan se hvad:** Alle, der har linket, kan se de uger af dit skema, der ligger i kalenderen. Del det
derfor ikke. Er det sluppet ud, så tryk **Nyt link**. Så slettes den gamle kalender på serveren, og det gamle
link holder op med at virke. Din kalendertjeneste (fx Proton, Apple eller Microsoft) henter og gemmer
kalenderen efter sine egne regler.

**Retsgrundlag:** Kalenderen behandles, fordi det er nødvendigt for at levere den funktion, du selv slår til
(GDPR art. 6, stk. 1, litra b). Lærernavne og lokaler kommer med, fordi de står i dit skema.

**Hvor længe:** Kalenderen bliver overskrevet ved hver opdatering, så kun den nyeste udgave findes. Slår du
kalenderlinket fra, slettes den med det samme. Afinstallerer du udvidelsen, eller holder den op med at
opdatere, sletter serveren kalenderen automatisk efter 30 dage.

**Hvor:** Samme server hos Cloudflare som lærerbedømmelserne (se [Lærerbedømmelser](#lærerbedømmelser)).

### Assistenten med ChatGPT (valgfrit)

Assistenten virker kun, hvis du vælger **Fortsæt med ChatGPT** og logger ind med din egen OpenAI-konto.
Browseren beder dig om tilladelse, før udvidelsen kontakter OpenAI.

Når du skriver til Assistenten, sendes følgende til OpenAI:

- dine beskeder og samtalens tidligere beskeder
- dit navn, din skole og det aktuelle tidspunkt, så svarene passer til dig
- indholdet af de Lectio-sider og dokumenter, som assistenten vælger at læse for at svare. Det kan være
  skema, opgaver, beskeder, karakterer, fravær og dokumenter
- bogtitler, fag, indholdsfortegnelser og tekst fra de iBøger, Assistenten slår op for at svare

Når du vælger **Opsummér siden**, sendes sidens titel og tekst til din valgte AI-udbyder.
Opsummeringen gemmes ikke som en samtale. Bruger du din egen API-nøgle, modtager den
udbyder, du har valgt, også dine spørgsmål og de opslag, der bruges til at besvare dem.

Assistenten kan kun *læse* Lectio. Den kan ikke sende beskeder, aflevere opgaver eller ændre noget.
Forespørgslerne sendes med `store: false`, så OpenAI bliver bedt om ikke at gemme svarene. OpenAIs
behandling er dog omfattet af OpenAIs egne vilkår og [privatlivspolitik](https://openai.com/policies/privacy-policy).
Du kan logge ud af Assistenten igen. Så tilbagekaldes dit login hos OpenAI.

### MCP-server (valgfrit)

Hvis du slår **Tillad MCP-klienter** til, forbinder udvidelsen sig til en MCP-server, som du selv kører på
din egen computer (`127.0.0.1`). Den kan kun bruges med den parringsnøgle, du får vist. Serveren kan bruge de
samme skrivebeskyttede Lectio-værktøjer som Assistenten. Hvad der derefter sker med dataene, afhænger af den
MCP-klient, du selv har tilsluttet (fx Claude eller Cursor), og af dens vilkår.

### Lærerbedømmelser

Du kan give dine lærere 👍 eller 👎 på deres side, i deres kort og i lærerlisten. Funktionen er slået til fra start,
men der sendes intet, før du trykker **Vis bedømmelser** (eller slår den til under **Indstillinger →
Bedømmelser**), og browseren beder dig om tilladelse til at kontakte Lectiomizers server. Du kan slå
funktionen fra under **Indstillinger → Bedømmelser**. Du har højst én stemme per lærer og kan altid ændre
eller fjerne den ved at trykke på knappen igen.

Skolens lokaler kan bedømmes på samme måde: på lokalets side, i lokalets kort og i lokalelisten. Det virker og
gemmes præcis som for lærere, blot med lokalets Lectio-id i stedet for lærerens (og koden for lokalet laves med et
andet præfiks, så et lokale og en lærer med samme id ikke blandes sammen). Det slås til og fra for sig under
**Indstillinger → Bedømmelser → Bedøm lokaler**. Et lokale er ikke en person, så ud over dine egne id'er og din
stemme indgår der ingen personoplysninger.

**Hvad der sendes:** Når du åbner en lærers side, lærerlisten eller stemmer, sendes din skoles nummer, lærerens
Lectio-id (`laererid`), dit eget elev-id (`elevid`) og eventuelt din stemme (op, ned eller fjern) over en
krypteret forbindelse (HTTPS) til Lectiomizers server. Der sendes ingen navne og intet andet fra Lectio. Dit
elev-id bruges til at sikre, at du kun har én stemme, og til at vise dig din egen stemme.

**Hvad der gemmes:** Serveren laver straks id'erne om til koder med HMAC-SHA256 og en hemmelig nøgle, som
kun ligger på serveren. Den gemmer kun:

- en kode for læreren
- en kode for dig, som er forskellig for hver lærer, så dine stemmer på forskellige lærere ikke kan kobles sammen
- din stemme (+1 eller −1)
- datoen for stemmen (kun dagen, ikke klokkeslættet)

**Hvad der ikke gemmes:** navne, skole-, lærer- og elev-id'er i læsbar form, din IP-adresse og
forespørgslerne selv. Serveren fører ingen adgangslog. Til drift gemmes fejltyper og antal slettede
udløbne poster i Cloudflare Workers Logs, uden indholdet af forespørgsler eller kalenderlinks. IP-adresser bruges kun i
hukommelsen til at begrænse, hvor mange kald der kan komme fra samme sted, og skrives aldrig ned.
For at opdage forsøg på at stemme mange gange på én lærer tælles stemmerne per lærer i 15 minutter ad gangen.
Tælleren hører til lærerens kode, ikke til dig, og slettes efter ca. 15 minutter.

**Hvem kan se hvad:** Elever med funktionen slået til ser ét samlet tal for hver lærer (antal 👍 minus antal
👎, så det kan være negativt), men ikke hvem der har stemt hvad. Tallet vises først, når mindst 5 elever har
stemt på læreren, så ingen kan gætte en enkelt stemme. Du ser din egen stemme. Koderne kan ikke regnes baglæns uden den hemmelige
nøgle. Koderne er pseudonymer, ikke fuld anonymisering: Den, der driver serveren og har nøglen, kunne i
princippet prøve alle elev-id'er på en skole igennem. Det gør vi ikke, undtagen når det er nødvendigt for at
opfylde en anmodning om dine rettigheder eller en lærers fravalg.

**Hvad tallet ikke er:** Tallet er elevernes samlede indtryk og intet andet. Det siger ikke, hvorfor nogen har
stemt, og serveren kan ikke kontrollere, at hver stemme kommer fra en rigtig elev på skolen. Det er derfor
ikke egnet som dokumentation i en klage over en lærer, og vi bruger det ikke til at vurdere eller sammenligne
lærere. Vil du klage over en lærer, så gå til skolens ledelse eller elevråd med det konkrete forhold.

**Retsgrundlag:** Dine egne id'er og din stemme behandles, fordi det er nødvendigt for at levere den funktion,
du selv tager i brug (GDPR art. 6, stk. 1, litra b). Oplysningerne om lærerne behandles på grundlag af en
legitim interesse: elevers mulighed for at give udtryk for, hvordan de oplever undervisningen (art. 6, stk. 1,
litra f). Afvejningen af den interesse mod lærernes står i
[Lærerbedømmelser: afvejning og konsekvensanalyse](docs/laererbedoemmelser-afvejning.md).

**Hvor længe:** Din stemme gemmes i højst ét år, efter at du sidst har givet eller ændret den. Serveren sletter
hver nat de stemmer, der er blevet ældre end det. Den slettes før, hvis du selv fjerner den, eller hvis læreren
fravælger bedømmelser. Vil du beholde en stemme, så stem igen. Så tæller året forfra.
Slår du funktionen fra, sender Lectiomizer ikke længere noget, men stemmer, du allerede har afgivet, bliver
liggende, indtil året er gået. Du kan fjerne dem før ved at slå funktionen til igen og trykke på din stemme,
eller ved at skrive til os (se [Dine rettigheder](#dine-rettigheder)).

**Hvor:** Serveren kører hos Cloudflare (`lectiomizer.turtlezz.dk`), som er vores databehandler, og
databasen ligger i EU. Cloudflare er en amerikansk virksomhed og er certificeret under EU-U.S. Data Privacy
Framework. Som ved enhver hjemmeside ser Cloudflare din IP-adresse, når forespørgslen passerer dets net. Vi
logger den ikke.

### Optælling af installationer

Når du installerer Lectiomizer, sender udvidelsen én gang en forespørgsel til Lectiomizers server
(`lectiomizer.turtlezz.dk`), så vi kan vise på hjemmesiden, hvor mange gange den er installeret. Det sker kun ved
installationen, ikke ved opdateringer eller når du bruger udvidelsen.

**Hvad der sendes:** ingenting ud over selve forespørgslen. Der er ingen id, intet fra Lectio og intet om din
browser eller computer.

**Hvad der gemmes:** kun dagens dato og et tal, der tælles én op. Serveren kan ikke skelne én installation fra
en anden og kan ikke koble optællingen til dig eller til lærerbedømmelser. Din IP-adresse bruges kun i
hukommelsen til at begrænse, hvor mange optællinger der kan komme fra samme sted, og skrives aldrig ned.

**Firefox:** Firefox spørger i installationsdialogen, om udvidelsen må sende tekniske data. Fravælger du det,
sendes der intet. Du kan ændre det senere under `about:addons`.

**Retsgrundlag og opbevaring:** Tallet er ikke en personoplysning. Det gemmes, så længe Lectiomizer findes, og
er offentligt på hjemmesiden.

### Andre forespørgsler

- **YouTube:** Når en lektie eller besked indeholder et YouTube-link, henter udvidelsen videoens titel og
  miniaturebillede fra YouTube uden cookies. YouTube kan se din IP-adresse og videoens id.
- **Opdateringer:** Browseren henter opdateringer fra Chrome Web Store, Firefox Add-ons eller GitHub,
  afhængigt af hvor du har installeret udvidelsen.
- **Nyheder efter en opdatering:** Når udvidelsen er blevet opdateret, henter den versionsnoterne fra
  Lectiomizers offentlige udgivelser på GitHub én gang for at vise, hvad der er nyt. Der sendes intet fra
  Lectio; GitHub kan se din IP-adresse.

## Tilladelser

| Tilladelse | Hvorfor |
| --- | --- |
| `lectio.dk` | Læse dine Lectio-sider med din egen session |
| `storage` | Gemme indstillinger og data lokalt |
| `alarms` | Tjekke Lectio for ændringer med det interval, du vælger |
| `notifications` | Give dig besked om ændringer, beskeder og opgaver |
| `tabs` | Åbne Lectiomizer og Lectio-faner og finde dit login-vindue |
| `identity` | Logge ind hos Google og ChatGPT |
| `googleapis.com` | Google Kalender (kun når du har forbundet) |
| `openai.com` (valgfri) | Assistenten. Der spørges først, når du slår den til |
| `127.0.0.1` (valgfri) | MCP-serveren. Der spørges først, når du slår den til |
| `lectiomizer.turtlezz.dk` (valgfri) | Lærerbedømmelser. Der spørges først, når du trykker **Vis bedømmelser** |
| `offscreen` (kun Chrome) | Køre baggrundsopgaver, som Chrome ellers ikke tillader |

I Firefox erklærer udvidelsen, at den sender *webstedsindhold* (dit skema til Google Kalender). Samtykke til
*personlig kommunikation* (Assistenten) og *personligt identificerende oplysninger* (dit elev-id til
lærerbedømmelser) bliver først spurgt om, når du tager funktionen i brug.

## Til lærere

Elever med Lectiomizer kan give deres lærere 👍 eller 👎 (se [Lærerbedømmelser](#lærerbedømmelser)). Er du lærer,
behandler vi derfor oplysninger om dig, selvom du ikke selv har givet os dem.

- **Hvad vi har om dig:** en kode lavet ud fra din skoles nummer og dit Lectio-id, og stemmerne om dig. Vi har
  ikke dit navn, din e-mail eller andet fra Lectio. Id'erne kommer fra elevernes udvidelse.
- **Hvem ser det:** kun elever med funktionen slået til. De ser ét samlet tal, når mindst 5 har stemt, og ikke,
  hvem der har stemt. Der er ingen kommentarer eller fritekst, og tallet ligger ikke på en åben hjemmeside.
- **Formål og retsgrundlag:** elevernes mulighed for at give udtryk for, hvordan de oplever undervisningen
  (legitim interesse, GDPR art. 6, stk. 1, litra f). Vi bruger ikke tallet til at vurdere dig og deler det ikke
  med din skole. Afvejningen står i [Lærerbedømmelser: afvejning og konsekvensanalyse](docs/laererbedoemmelser-afvejning.md).
- **Fravalg:** Du kan gøre indsigelse og fravælge bedømmelser ved at skrive til
  [ov@turtlezz.dk](mailto:ov@turtlezz.dk) med din skole og dit navn. Så slettes alle stemmer om dig, og der kan
  ikke afgives nye. Elever ser i stedet "Læreren har fravalgt bedømmelser". Vi behandler henvendelsen hurtigst
  muligt og senest inden for 30 dage. Din mail slettes, når fravalget er gennemført. Du kan også fortryde
  fravalget. De slettede stemmer kommer ikke igen.
- **Indsigt:** Du kan få at vide, hvilket tal der står ved dit navn, og hvor mange stemmer det bygger på.
- **Klage:** Se [Dine rettigheder](#dine-rettigheder).

## Børn og unge

Lectiomizer er lavet til gymnasieelever, og nogle brugere kan være under 18 år. Vi indsamler ingen data om
dig, bortset fra de koder og stemmer, der gemmes, når du bruger lærerbedømmelser. Vi har gjort dem så få og så
svære at føre tilbage til dig som muligt (se [Lærerbedømmelser](#lærerbedømmelser)). Hvis du forbinder Google
eller ChatGPT, gælder de tjenesters egne aldersgrænser og vilkår.

## Dine rettigheder

Vi opbevarer ingen oplysninger om dig ud over koderne og stemmerne fra lærerbedømmelser og, hvis du har slået
det til, din krypterede kalender (se [Kalenderlink](#kalenderlink-valgfrit)). Efter GDPR har du ret
til indsigt, berigtigelse og sletning, ret til at gøre indsigelse og ret til at begrænse behandlingen.

- **Elever:** Du kan se og slette dine stemmer direkte i udvidelsen ved at trykke på din stemme. Kan du ikke
  det, fx fordi du har afinstalleret udvidelsen, så skriv til [ov@turtlezz.dk](mailto:ov@turtlezz.dk) med din
  skoles nummer og dit elev-id. Så finder og sletter vi dine stemmer.
- **Lærere:** Se [Til lærere](#til-lærere).

Vi svarer hurtigst muligt og senest inden for 30 dage.

Du har også fuld kontrol over de lokale data:

- Slet samtaler i Assistenten.
- Ryd gemte profilbilleder og sider til offline-visning med **Ryd cache** under **Indstillinger → Gemte data**.
- Afbryd Google Kalender og ChatGPT og slå kalenderlinket fra under **Indstillinger**. Slår du kalenderlinket
  fra, slettes kalenderen også på serveren.
- Afinstaller udvidelsen for at slette alt, den har gemt.

For data hos Google eller OpenAI skal du kontakte dem direkte.

**Klage:** Er du utilfreds med, hvordan vi behandler dine oplysninger, så skriv gerne til os først. Du kan
altid klage til Datatilsynet, Carl Jacobsens Vej 35, 2500 Valby, [datatilsynet.dk](https://www.datatilsynet.dk),
[dt@datatilsynet.dk](mailto:dt@datatilsynet.dk).

## Ændringer

Hvis vi ændrer, hvad udvidelsen gør med dine data, opdaterer vi denne politik og datoen øverst. Større
ændringer bliver også nævnt i udgivelsesnoterne.

## Kontakt

Har du spørgsmål om privatliv, så opret en sag på
[GitHub](https://github.com/Turtlezztz/lectiomizer-extension/issues), eller skriv til
[ov@turtlezz.dk](mailto:ov@turtlezz.dk). Anmodninger om dine rettigheder og lærere, der vil fravælge
bedømmelser, skal gå til e-mailen.

Lectiomizer er et uafhængigt projekt og er ikke tilknyttet eller godkendt af Lectio, Macom, Google eller
OpenAI.
