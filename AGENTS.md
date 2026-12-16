# Snabbkassan – projektinformation

## Syfte och arkitektur

Snabbkassan är en enkel, mobilanpassad kiosk-kassa för föreningar, lag och skolklasser. Den officiella adressen är https://snabbkassan.se/ och appen hostas på GitHub Pages från `main`.

- Håll appen enkel att hosta på GitHub Pages. Flera filer får användas; undvik byggsteg om det är praktiskt möjligt.
- Målet är att appen ska kunna starta och fungera offline efter första besöket. Det är ännu inte implementerat: det finns ingen service worker, och en hemskärmsgenväg garanterar inte offline-start.
- Behåll ett snabbt kassaflöde: tryck på en vara för att lägga till en, använd minusknappen för att minska antalet och visa summan både överst och i kvittosammanfattningen. Priser ändras i redigeringsläget.
- Gränssnittet är på svenska och ska fungera väl på mobil. Undvik att ändra användarens sparade sortiment utan uttryckligt val.

## Befintlig data och funktionalitet

- Sortimentet lagras per webbläsare och enhet i `localStorage` under `snabbkassan_sortiment_v1`. Befintliga sparade listor ersätts inte när standardprodukterna ändras. Den pågående beställningen sparas inte vid omladdning.
- `Avsluta köp` sparar avslutade köp under `snabbkassan_forsaljning_v1` innan beställningen rensas; tomma köp sparas inte. Om lagring misslyckas behålls beställningen. Försäljningsdialogen visar totalsumma, summerar varor efter namn och kan nollställa försäljningen efter bekräftelse. `Rensa` kastar bara bort den pågående beställningen.
- Delningslänkar och QR-koder innehåller en ögonblicksbild av sortimentet i URL-hashen, inte en synkroniserad lista. Kategorier kodas som siffror; bevara kompatibilitet med äldre länkar med kategorinamn eller utan kategori. Produktordningen är listans ordning. Information i en delad länk kan läsas av den som får länken.
- Produkter utan kategori behandlas som Övrigt. Vid gruppering är ordningen Snacks, Dricka, Övrigt; sortering inom kategorierna ska sparas och följa med vid delning.
- Rensning av sortiment kräver bekräftelse och knappen har en tre sekunders nedräkning. Den tar bort alla produkter och rensar den pågående beställningen, men påverkar inte sparad försäljning.

## Utveckling och verifiering

- Huvudapplikationen finns i `index.html`, `styles.css`, `app.js` och `qr.js` (ES-moduler utan byggsteg); favicon, hemskärmsikoner, `robots.txt`, `sitemap.xml` och `llms.txt` ligger i separata filer. Appnamnet för hemskärmen är Snabbkassan.
- Installationsknappen använder webbläsarens installationsprompt när den finns, annars en guide. Stöd och beteende varierar mellan webbläsare; installation är inte samma sak som offline-stöd.
- Dra och släpp används i redigeringsläget via handtaget, även mellan kategorier; resten av kortet kan användas för sidrullning. Testa ändringar på pekskärm när det är möjligt. Automatisk rullning under dragning har lyfts som ett möjligt problem men har inte bekräftats genom användartest.
- Aktuella uppgifter och historik finns i `TODO.md`. Markera inte en delvis färdig funktion som helt klar.
