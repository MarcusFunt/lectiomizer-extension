> Historical upstream assessment. It identifies the original operator and does not establish a legal basis for a separate fork or deployment. See [current privacy notes](../PRIVACY.md).

# Lærerbedømmelser: afvejning og konsekvensanalyse

*Senest opdateret: 1. december 2026 (minimum på 5 stemmer tilføjet)*

Dette dokument beskriver, hvorfor og hvordan Lectiomizer behandler oplysninger om lærere og elever, når elever
giver lærere 👍 eller 👎. Det indeholder afvejningen af legitim interesse (GDPR art. 6, stk. 1, litra f), en
forenklet konsekvensanalyse (art. 35) og fortegnelsen over behandlingen (art. 30).

Dokumentet er skrevet af den dataansvarlige og er ikke en juridisk udtalelse. Det bliver opdateret, når
funktionen ændres. Den tekniske beskrivelse står i [`server/README.md`](../server/README.md), og det, brugerne
får at vide, står i [privatlivspolitikken](upstream/PRIVACY-2026-12-02.md#lærerbedømmelser).

## 1. Dataansvarlig

Oscar Vejgaard, der udvikler og driver Lectiomizer som privatperson. Kontakt: [ov@turtlezz.dk](mailto:ov@turtlezz.dk).

Lectiomizer er ikke tilknyttet Lectio, Macom eller nogen skole. Skolerne er ikke dataansvarlige for denne
behandling.

## 2. Hvad funktionen gør

En elev med Lectiomizer kan give hver af sine skoles lærere én stemme: 👍 (+1) eller 👎 (−1). Eleven kan ændre
eller fjerne stemmen. Elever, der bruger funktionen, ser ét samlet tal per lærer (antal 👍 minus antal 👎) på
lærerens side, i lærerens kort og i lærerlisten, samt deres egen stemme. Tallet vises først, når mindst 5
elever har stemt på læreren. Indtil da ser eleverne kun en streg. Ingen kan se, hvem der har stemt hvad.

Der er ingen fritekst, ingen kommentarer, ingen karakterskala og ingen rangliste på tværs af skoler.

## 3. Formål

**Formålet** er at give elever en enkel og lavtærskel måde at udtrykke, hvordan de oplever en lærers
undervisning, og at lade andre elever på samme skole se det samlede indtryk.

**Det er ikke formålet**, og Lectiomizer bruger ikke tallet til:

- at dokumentere klager over en lærer eller som grundlag for beslutninger om en lærers ansættelse,
- at profilere eller sammenligne lærere på tværs af skoler,
- reklame, salg eller statistik.

Tallet er heller ikke egnet som dokumentation. Det er anonymt, siger intet om hvorfor, og serveren kan ikke
verificere, at en stemme kommer fra en rigtig elev på skolen (se afsnit 6). En elev, der vil klage over en
lærer, bør gå til skolens ledelse eller elevråd med konkrete forhold. Dette formål indgår i afvejningen
nedenfor: Bliver tallet brugt til at træffe beslutninger om lærere, vejer det tungere for lærerne.

## 4. Oplysninger og registrerede

| Hvem | Hvad der sendes til serveren | Hvad der gemmes |
| --- | --- | --- |
| Lærere | Skolens nummer og lærerens Lectio-id (`laererid`) | En kode for læreren (HMAC-SHA256), summen af stemmer, evt. fravalg med dato |
| Elever | Skolens nummer og elevens Lectio-id (`elevid`) | En kode for eleven, som er forskellig for hver lærer, stemmen (+1/−1) og datoen |
| Lærere, der fravælger | Navn, skole og e-mail i en mail | Mailen slettes, når fravalget er gennemført |

Der behandles ingen følsomme oplysninger (art. 9) og ingen oplysninger om strafbare forhold.

Koderne er pseudonymer og ikke anonyme data. Den dataansvarlige har nøglen og kan i princippet finde tilbage
til id'erne ved at prøve alle id'er på en skole igennem. Det gøres ikke, undtagen for at gennemføre en læreres
fravalg eller en anmodning fra en registreret.

## 5. Retsgrundlag

| Behandling | Retsgrundlag |
| --- | --- |
| Elevens egne id'er og stemme | Art. 6, stk. 1, litra b: nødvendigt for at levere den funktion, eleven selv tager i brug ved at trykke **Vis bedømmelser** eller slå den til |
| Oplysninger om lærere (kode og samlet tal) | Art. 6, stk. 1, litra f: legitim interesse, se afsnit 6 |
| Fravalgsmails fra lærere | Art. 6, stk. 1, litra c: nødvendigt for at efterleve lærerens indsigelse (art. 21) |

## 6. Afvejning af legitim interesse

### 6.1 Er der en legitim interesse?

Ja. Eleverne har en interesse i at kunne ytre sig om den undervisning, de selv modtager, og i at kende andre
elevers samlede indtryk. Det er beskyttet af ytringsfriheden (grundlovens § 77 og EMRK art. 10). Den
dataansvarlige har en interesse i at tilbyde funktionen. Undervisning er et offentligt hverv, og vurderinger af
det faglige virke ligger tæt på den kerne, ytringsfriheden skal beskytte.

### 6.2 Er behandlingen nødvendig?

Skolernes egne evalueringer findes, men resultaterne deles normalt ikke med eleverne, og eleverne styrer dem
ikke. Formålet kan altså ikke nås med dem.

Behandlingen er gjort så lille som muligt:

- kun ±1, ingen fritekst og ingen skala,
- der sendes kun id-numre, ingen navne,
- id'erne hashes med det samme og gemmes aldrig i læsbar form,
- elevens kode er forskellig for hver lærer, så elevens stemmer ikke kan kobles sammen,
- datoer gemmes kun som dag, og IP-adresser gemmes ikke,
- tallet vises først, når mindst 5 elever har stemt.

Elevens id sendes også, når eleven blot ser tallet, fordi serveren svarer med elevens egen stemme. Det hashes
på samme måde som ved en stemme og gemmes ikke.

### 6.3 Lærernes interesser og rimelige forventninger

Det taler for lærerne:

- Det er en vurdering af dem i deres arbejde, som de ikke selv har valgt, og som de ikke kan svare på.
- Et negativt tal kan påvirke, hvordan elever og kolleger ser dem. Uden fritekst ved ingen, hvad det bygger på.
- Med få stemmer kan tallet være tilfældigt. Derfor vises det først ved 5 stemmer, men også 5 stemmer er et
  spinkelt grundlag.
- Tallet kan manipuleres: Elev-id'er kan ses af alle på skolen, og nøglen i udvidelsen kan pakkes ud. En
  person kan derfor stemme i andres navn eller med opdigtede id'er. Grænser per IP og per lærer gør det kun
  langsommere.
- Lærerlisten viser alle lærernes tal ved siden af hinanden, så de kan sammenlignes på skolen.
- Lærerne bliver ikke informeret aktivt om, at de bedømmes.

Lærere må forvente, at elever vurderer deres undervisning, også uden for skolens egne rammer, og at elever
taler sammen om det. De må ikke forvente en fast, offentlig score med navn eller fritekst.

### 6.4 Det, der taler for behandlingen

- Ingen fritekst. Der kan ikke skrives krænkende, usande eller personlige udsagn, kun en simpel vurdering.
- Tallet er kun synligt i udvidelsen for brugere af funktionen, ikke på en åben hjemmeside, og det kan ikke
  findes via søgemaskiner.
- Ingen elev kan identificeres. Det beskytter også elever mod repressalier.
- Lærere kan fravælge med en mail. Så slettes alle stemmer om dem, og der kan ikke afgives nye (art. 21).
- Ingen kommerciel brug, ingen profilering på tværs af skoler, data ligger i EU.

### 6.5 Konklusion

Den dataansvarlige vurderer, at elevernes interesse i at kunne udtrykke sig om undervisningen kan veje tungere
end lærernes interesse, fordi behandlingen er meget begrænset (kun ±1, ingen fritekst, ingen navne gemt),
fordi tallet kun vises internt for brugerne, og fordi lærerne kan fravælge.

Vurderingen er dog snæver. Tallet vises først ved 5 stemmer, så en enkelt elev hverken kan bestemme det eller
genkendes på det. Stemmer slettes automatisk efter et år, så tallet afspejler elevernes nuværende indtryk og
ikke gamle elevers. Det, der svækker vurderingen mest, er, at lærerne ikke informeres aktivt.
Bliver funktionen udvidet med fritekst, offentlig visning eller brug i forhold til skolerne, skal afvejningen
laves om, og resultatet bliver sandsynligvis et andet.

Til sammenligning fandt den tyske forbundsdomstol (BGH, 23. juni 2009, VI ZR 196/08, *spickmich.de*), at en
side med elevers bedømmelser af lærere var lovlig. Den lagde blandt andet vægt på, at kun skolens egne elever
kunne se bedømmelserne, at de ikke kunne findes via søgemaskiner, og at bedømmelserne gjaldt arbejdet og ikke
privatlivet. Dommen er fra før GDPR og fra tysk ret, men argumenterne svarer til dem ovenfor.

## 7. Risici (forenklet konsekvensanalyse)

Funktionen bedømmer personer systematisk, og en del af brugerne er under 18 år. Derfor er risiciene gennemgået
her.

| Risiko | For hvem | Sandsynlighed | Alvor | Foranstaltning |
| --- | --- | --- | --- | --- |
| Manipuleret eller misvisende score | Lærer | Mellem | Mellem | Grænser per IP og lærer. Ingen fritekst. Stemmer udløber efter et år. Tallet vises først ved 5 stemmer |
| Score bruges som "bevis" over for skolen | Lærer | Lav–mellem | Høj | Formålet udelukker det (afsnit 3), og det står i privatlivspolitikken |
| Elev kan identificeres ved få stemmer | Elev | Lav | Lav–mellem | Tallet vises først ved 5 stemmer |
| Elev identificeres af den dataansvarlige | Elev | Lav | Mellem | Koder per lærer, nøglen kun på serveren, ingen logning |
| Læk af databasen | Begge | Lav | Lav | Kun koder. Uden nøglen kan de ikke regnes tilbage |
| Læk af både database og nøgle | Begge | Meget lav | Mellem | Nøglen kun som Cloudflare-secret og i password manager |
| Lærere ved ikke, at de bedømmes | Lærer | Høj | Mellem | Afsnit til lærere i privatlivspolitikken og på hjemmesiden. Aktiv information er ikke mulig |

Med foranstaltningerne vurderes den samlede risiko som lav til mellem. Der er ikke behov for forudgående
høring af Datatilsynet (art. 36).

## 8. Foranstaltninger

**Gennemført**

- HMAC-koder med en hemmelig nøgle. Rå id'er gemmes aldrig.
- Elevens kode er forskellig per lærer.
- Ingen IP-adresser, adgangslog, analyse eller fejllogning af input.
- Database i Cloudflare D1 med EU-jurisdiktion.
- Grænser per IP (i hukommelsen) og per lærer (15 minutter).
- Fravalg for lærere med sletning, behandlet senest inden for 30 dage.
- Automatisk sletning: Hver nat sletter serveren stemmer, der ikke er givet eller ændret inden for det seneste år
  (Cron Trigger på Workeren).
- Minimum på 5 stemmer: Serveren svarer ikke med tallet, før mindst 5 elever har stemt på læreren. Det gælder
  også svaret på en stemme.
- Browseren spørger om tilladelse, før noget sendes. Firefox spørger desuden om samtykke til at sende
  identificerende oplysninger.
- Privatlivspolitik med afsnit til både elever og lærere, og en side til lærere på hjemmesiden.

**Overvejet og fravalgt**

- At informere skolerne eller lærerne aktivt: ikke muligt.
- At gemme elevens egen stemme lokalt, så elevens id kun sendes, når eleven stemmer: Id'et hashes og gemmes ikke,
  når eleven blot ser tallet, så det ville ikke ændre, hvad der gemmes.
- At skjule, at en lærer har fravalgt: Det siger intet om læreren ud over, at fravalget virker.
- At skrive ved knappen **Vis bedømmelser**, at elevens id sendes: Det står i indstillingerne og i
  privatlivspolitikken, og browseren spørger om lov, før noget sendes.

## 9. Fortegnelse over behandlingen (art. 30)

| | |
| --- | --- |
| Dataansvarlig | Oscar Vejgaard, ov@turtlezz.dk |
| Formål | Lade elever give lærere 👍/👎 og se et samlet tal (afsnit 3) |
| Registrerede | Elever og lærere på skoler, hvor elever bruger Lectiomizer |
| Oplysninger | Pseudonymiserede koder for lærer og elev, stemme (±1), dato (dag). Fravalg: kode og dato |
| Modtagere | Elever, der bruger funktionen, ser det samlede tal (når mindst 5 har stemt) og deres egen stemme. Ingen andre |
| Databehandler | Cloudflare, Inc. (Workers og D1), efter Cloudflares databehandleraftale |
| Overførsel til tredjelande | Databasen ligger i EU. Cloudflare er en amerikansk virksomhed og er certificeret under EU-U.S. Data Privacy Framework |
| Sletning | Eleven kan slette sin stemme når som helst. Et fravalg sletter alle stemmer om læreren. Stemmer slettes automatisk ét år efter, at de sidst er givet eller ændret. Tællere til grænsen per lærer slettes efter ca. 15 minutter. Fravalgsmails slettes, når fravalget er gennemført |
| Sikkerhed | HTTPS, HMAC-SHA256 med hemmelig nøgle, ingen logning, adgang til Cloudflare-kontoen kun for den dataansvarlige |

## 10. Revurdering

Afvejningen gennemgås igen, når funktionen ændres, hvis en lærer
eller skole gør indsigelse mod hele funktionen, og ellers mindst én gang om året.
