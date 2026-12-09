# TODO: Kiosk Kassa (Single-File Web App för GitHub Pages)

## Mål & Arkitektur
Utveckla den bifogade `index.html` till en komplett, mobilanpassad kiosk-kassa som andra föreningar, lag och skolklasser kan använda direkt.
- **Viktigt arkitekturkrav:** Behåll hela applikationen i **en enda fristående `index.html`** (all CSS och JavaScript inline, inga byggsteg/bundlers) så att den är minimal, supersnabb och enkel att hosta på GitHub Pages.
- Behåll det befintliga, snabba kassaflödet: klick på varukort = `+1`, automatisk `−`-knapp när antal > 0, sticky summering högst upp + kvittosammanfattning längst ner med **Rensa**-knappar, samt direkt redigerbara prisfält på varje vara.

---

## TODO
1. Förklaringstext när man starta appen eller på annat lämpligt ställe "om"? Som förklarar att ingen data sparas i något moln, därvar fungerar inte sync mellan enheter. Men å andra sidan finns inga risker eller databehandling. Inga konton eller lösenord.

2. Lägg till typ på produkt. Så dricka kan listas separat från övrigt.

3. Möjlighet att ändra sortering av sortimentet. Sätt en sort order. Eller kanske drag and drop när man är i redigera läget.

4. GUI. Byt ut textbox för att ändra pris direkt. När man är i editläget så kan man klicka på priset för att ändra bara. Lägg till en pen-ikon på redigera knapp. Och den delningsikon på Dela-knapp.

5. Istället för rensa - klicka på typ "Betalat och klar". Och då spara den undan till en totalsummering. Längst ner på lämpligt ställe kan en totalsumma visas (dock blir det ju bara din summa på din enhet). En rensa knapp kanske också ska finnas kvar på ett diskret ställe för att bara kasta bort ett köp. Det behövs också en diskret knapp för att rensa totalsumman.

6. Skapa URL snabbkassan.se. Lägg till SEO. Går det att ha enkel tracking bara för att se antal besökare?

7. Lägg till logotyp och favicon.

8. Utöka med ett läge för poängräkning. Om man vill använda listan för att exmepelvis lägga till personer och istället räkna poäng. Detta ska vara ett mode man i så fall får slå på. Kanske till och med blir en undersida så de inte blandas ihop.



## Changelog (Features)

### 1. Färre startprodukter & hantering av eget sortiment
- [x] **Minska startlistan till 2–3 exempelprodukter** (t.ex. `Korv med bröd` 20 kr, `Kaffe` 20 kr, `Festis` 10 kr) så att appen känns ren och redo att anpassas för vilken kiosk som helst.
- [x] **Lägg till ny produkt:** Skapa ett formulär eller en dialogruta (t.ex. via en `+ Lägg till vara`-knapp) där användaren anger:
  - **Produktnamn** (textfält).
  - **Pris** som börjar på `10` kr som standard.
  - Knappar för **`- 5 kr`** och **`+ 5 kr`** bredvid prisfältet för snabb justering (minst `0 kr`).
  - Möjlighet att klicka direkt i prisfältet för att skriva in valfri siffra med tangentbordet.
- [x] **Ta bort / hantera varor:** Gör det enkelt att ta bort en produkt ur sortimentet (t.ex. via ett redigeringsläge så man inte råkar radera varor mitt i en försäljning) samt en knapp för att återställa till de 3 standardprodukterna.

### 2. Lagring (`localStorage`) & varning vid omladdning
- [x] **Spara hela sortimentet i `localStorage`:** Lagra både egenskapade varor, borttagna varor och ändrade priser i `localStorage` (istället för `sessionStorage`, som töms om fliken stängs). Då finns hela produktlistan kvar även om mobilen låses eller webbläsaren laddas om.
- [x] **Varning vid omladdning (`beforeunload`):** Aktivera webbläsarens bekräftelsedialog (*"Vill du ladda om sidan?"*) när det finns en pågående beställning (`antal valda varor > 0`), så att kassapersonalen inte av misstag rensar en pågående kunds varukorg genom att dra ner sidan.

### 3. Dela produktlista via länk och QR-kod
- [x] **Dela-knapp & dialogruta:** Lägg till en tydlig knapp (**Dela lista**) som öppnar en modal/dialogruta.
- [x] **Ögonblicksbild i URL-hash:** Koda in hela nuvarande produktlista (namn och priser) kompakt i webbadressens hash (t.ex. `#lista=<UTF-8-säker Base64-JSON>`) så ingen databas krävs.
  - När någon öppnar en delad länk ska listan läsas in automatiskt (visa gärna en bekräftelsedialog om mottagaren redan har en egen sparad lista i `localStorage`, så inget skrivs över oavsiktligt).
- [x] **QR-kod + Kopiera länk:**
  - Visa en **QR-kod** i dialogrutan som kollegor i kiosken kan skanna direkt med mobilkameran för att få upp exakt samma sortiment (inbyggd SVG-baserad QR-generator direkt i `index.html`, inga externa beroenden).
  - Visa den genererade länken med en **Kopiera länk**-knapp och visuell bekräftelse (*"Kopierad!"*).
- [x] **Tydlig varningstext i dialogrutan:** Lägg in en synlig informations-/varningsruta i delningsdialogen som förklarar att delningen **endast är en ögonblicksbild** av hur listan ser ut just nu – ändringar som görs efteråt synkas inte automatiskt mellan olika mobiler.

### 4. Spara till hemskärmen (App-läge & guide)
- [x] **PWA-anpassning i single-file:** Lägg in meta-taggar (`apple-mobile-web-app-capable`, `mobile-web-app-capable`, `theme-color`) samt ett inline Web App Manifest (`data:application/manifest+json,...` med inbäddad SVG-ikon) så att sidan öppnas i fristående helskärmsläge utan webbläsarens adressfält och utan oavsiktlig "pull-to-refresh" när den startas från hemskärmen.
- [x] **Knapp "Spara på hemskärmen":** Lägg till en knapp i gränssnittet som:
  - Triggar webbläsarens inbyggda installationsprompt (`beforeinstallprompt`) direkt om enheten stödjer det (Android/Chrome).
  - Annars öppnar en enkel, tydlig steg-för-steg-guide i en dialogruta för **iPhone (Safari: Dela-knappen → Lägg till på hemskärmen)** och **Android (Meny ⋮ → Lägg till på startskärmen)**, med förklaringen att detta förhindrar att man råkar ladda om sidan i webbläsaren.

---

## Publicering till GitHub & GitHub Pages
- [x] Initiera ett Git-repo i mappen (`git init -b main`), lägg till `index.html` och `TODO.md` och gör en commit.
- [x] Skapa ett publikt repo på GitHub (`snabbkassan/snabbkassan.github.io`) och pusha upp `main`-branchen.
- [x] Aktivera **GitHub Pages** från `main`-branchen (root `/`) så att appen blir publik på `https://snabbkassan.github.io/`.
