# SmartCart 6.0 — Porównywarka cen

Aplikacja webowa porównująca oferty z Google Shopping przez SerpApi. Pokazuje ceny, rozpoznane koszty dostawy, sumę całkowitą, filtry i historię wyszukiwań. Zawiera też koszyk wieloproduktowy, algorytm optymalizacji kombinacji sklepów oraz rozszerzanie list sprzedawców dla produktów.

## Wymagania
- Node.js 18 lub nowszy
- Klucz SerpApi: https://serpapi.com/ (usługa ma limity i może być płatna)

## Uruchomienie w Windows
1. Rozpakuj ZIP.
2. Zainstaluj Node.js LTS: https://nodejs.org/
3. Otwórz folder projektu w terminalu.
4. Uruchom `npm install`.
5. Skopiuj `.env.example` do pliku `.env`.
6. Wklej klucz do `SERPAPI_KEY=` w pliku `.env`.
7. Uruchom `npm start`.
8. Wejdź na `http://localhost:3000`.

## Sprawdzenie
- `npm run check` sprawdza składnię JavaScript.
- `npm test` uruchamia testy logiki cen, walut, linków, dostawy, optymalizatora koszyka i dopasowania modeli.
- `http://localhost:3000/api/health` sprawdza, czy serwer działa.

## Funkcje
- Automatyczne wyszukiwanie produktów.
- Ranking ofert z rozpoznaną ceną całkowitą.
- Sortowanie po cenie produktu, cenie z dostawą i sklepie.
- Filtr maksymalnej ceny, nazwy sklepu i znanego kosztu dostawy.
- Podsumowanie najtańszej oferty.
- Historia ostatnich wyszukiwań zapisana lokalnie w przeglądarce.
- Koszyk do 8 różnych produktów.
- Szerokie wyszukiwanie sprzedawców przez Google Shopping.
- Rozszerzanie listy sprzedawców przez Google Immersive Product API (do 13+ sklepów na produkt, jeśli dane są dostępne).
- Lista unikalnych sklepów i licznik znalezionych ofert.
- Konfiguracja liczby produktów rozszerzanych i stron dodatkowych sprzedawców w `.env`.
- Optymalizacja wyboru sklepu dla każdego produktu metodą programowania dynamicznego (DP po maskach sklepów).
- Możliwość rozdzielenia zakupów między sklepy, jeżeli suma produktów i dostaw jest niższa.
- Linki do ofert i miniatury produktów.
- Limit długości zapytania, timeout API i walidacja linków.

## Ważne ograniczenie dostawy
Źródło danych nie zawsze podaje koszt dostawy. Aplikacja nie zakłada wtedy darmowej wysyłki: pokazuje „Koszt dostawy nieznany” i wyłącza ofertę z rankingu sumy całkowitej. Rozpoznawane są kwoty w PLN oraz jawna informacja o darmowej dostawie. Inne waluty nie są automatycznie przeliczane.

Ceny i dostępność mogą się zmieniać. Przed zakupem sprawdź ostateczną kwotę w koszyku sklepu.

## Ważne ograniczenia optymalizatora koszyka
- Wynik jest minimum matematycznym dla ofert zwróconych przez dostawcę danych i maksymalnie 15 uwzględnionych sklepów, a nie gwarancją najniższej ceny na całym rynku.
- Dostawa jednego sklepu jest liczona raz według najwyższej rozpoznanej stawki spośród ofert tego sklepu w koszyku. To ostrożne przybliżenie, ponieważ API nie zawsze zna finalne reguły łączenia przesyłek, progi darmowej dostawy i adres kupującego.
- Oferty bez ceny lub rozpoznanej dostawy nie wchodzą do optymalizacji. Jawnie oznaczone jako niedostępne są pomijane; przy braku informacji o stanie magazynowym dostępność pozostaje niepotwierdzona.
- Przed zakupem należy zweryfikować koszyk i dostawę w sklepie.


## Rozszerzone źródła sklepów (v4.0)
Aplikacja korzysta z dwóch endpointów SerpApi: Google Shopping do wykrywania ofert oraz Google Immersive Product do pobierania dodatkowych sprzedawców dla wybranych produktów. Parametr `more_stores=true` pozwala uzyskać do 13 sklepów w jednym wyniku, a `stores_next_page_token` umożliwia pobranie kolejnych stron, jeśli są dostępne. Nie oznacza to dosłownie wszystkich sklepów w Polsce — zakres zależy od danych Google i dostępności ofert.

Dodatkowe zapytania mogą zużywać limit SerpApi (w praktyce do kilku dodatkowych zapytań na wyszukiwanie, zależnie od liczby znalezionych produktów i stron sprzedawców). Steruj nimi przez `MAX_EXPANDED_PRODUCTS` (domyślnie 5, maksymalnie 12) oraz `MAX_STORE_PAGES` (domyślnie 2, maksymalnie 5). Zwiększanie wartości zwiększa liczbę wywołań API i może podnieść koszt.

## Nowości wizualne 5.0
- Zakładki: Oferty, Koszyk, Ulubione, Historia cen.
- Ulubione oferty zapisywane lokalnie w przeglądarce.
- Historia najniższych znalezionych cen zbierana przy kolejnych wyszukiwaniach.
- Wykresy historii cen w przeglądarce (nie są to dane historyczne sprzed instalacji).
- Ikony sklepów na podstawie domeny oferty i zdjęcia produktów dostarczone przez źródło.
- Panel różnicy pomiędzy najtańszą i najdroższą znalezioną ofertą; nie należy interpretować go jako gwarantowanej oszczędności na całym rynku.

## Nowości SmartCart 6.0 (w przygotowaniu)
- Porównanie maksymalnie 5 produktów w osobnej zakładce; zestawienie do 3 ofert dla każdego produktu.
- Dopasowanie nazw produktów i oznaczeń modelu po stronie serwera.
- Etykieta dopasowania z wynikiem procentowym pomaga zauważyć możliwe różnice między wariantami.
- Porównanie i pozostałe ustawienia użytkownika w tej wersji są przechowywane lokalnie w przeglądarce.

### Ograniczenia dopasowania produktów
Wynik procentowy jest heurystyką podobieństwa tekstu, a nie potwierdzeniem identycznego numeru SKU/EAN. Różnice w pamięci, kolorze, generacji, rozmiarze i zestawie mogą nadal wymagać ręcznej weryfikacji. Nie traktuj etykiety „Model zgodny” jako gwarancji zgodności — sprawdź pełną specyfikację u sprzedawcy.

## Smart Search — inteligentne wyszukiwanie
Moduł `smart-search.js` lokalnie analizuje zapytania w języku naturalnym:
- rozpoznaje wybrane kategorie (telefony, laptopy, komputery, podzespoły, monitory, peryferia, telewizory i konsole);
- wyciąga jawny budżet, pojemność, pamięć RAM, częstotliwość odświeżania i wybrane kolory;
- koryguje wybrane, znane literówki bez zmieniania tokenów zawierających cyfry;
- usuwa z zapytania wyszukiwawczego wyrażenie budżetu, ale zachowuje numery modeli i parametry;
- porządkuje oferty według zgodności tekstowej, budżetu i ceny całkowitej, jeśli jest znana;
- pokazuje w interfejsie, jakie parametry zostały rozpoznane oraz dlaczego oferta otrzymała wyższą pozycję.

To lokalny system reguł i heurystyk, a nie duży model językowy. Wynik zgodności nie potwierdza identycznego SKU/EAN. Kategorie i słownik korekt są ograniczone; nieznane sformułowania mogą nie zostać rozpoznane. Oferty z nieznaną dostawą nie mogą być pewnie ocenione względem budżetu całkowitego.


## SmartCart 6.1 — Price Radar i PWA
- Alerty cenowe zapisywane lokalnie w przeglądarce; próg jest sprawdzany podczas kolejnego wyszukiwania tego samego zapytania.
- Alerty nie działają w tle, nie wysyłają e-maili i nie gwarantują monitorowania cen bez otwarcia aplikacji.
- Podstawowa obsługa PWA: manifest, rejestracja service workera i cache statycznego interfejsu do trybu offline. Wyszukiwanie ofert wymaga internetu i działającego API.
- Dane alertów, historii, ulubionych i porównania pozostają na urządzeniu; konta i synchronizacja między urządzeniami nie są jeszcze wdrożone.


## SmartCart 7.0 — stabilność, ranking i UX

- Ranking „Najlepsze dopasowanie” sortuje wyniki według lokalnej oceny trafności, rozpoznanego budżetu i ceny całkowitej. To algorytm regułowy, nie zewnętrzny model AI.
- Backend przechowuje krótką pamięć podręczną wyszukiwań (45 sekund, maksymalnie 100 zapytań), aby ograniczyć powtarzające się wywołania SerpApi.
- Endpoint wyszukiwania ma limit 30 zapytań na minutę na adres klienta, walidację długości zapytania i nagłówki bezpieczeństwa.
- Status `/api/health` pokazuje wersję aplikacji, konfigurację dostawcy wyszukiwania i liczbę wpisów cache — bez ujawniania klucza API.
- Interfejs poprawia nawigację klawiaturą, widoczność fokusu, obsługę mniejszych ekranów i preferencję ograniczenia animacji.
- Szybkie kolejne wyszukiwania nie nadpisują wyników nowszego zapytania odpowiedzią starszego.
- Alert cenowy nie wyświetla ponownie tego samego komunikatu przy każdym wyszukiwaniu, jeśli cena nie spadła dalej.
- Service worker otrzymał nową nazwę cache, aby wymusić odświeżenie zasobów po aktualizacji.
- Testy obejmują cache i ograniczanie częstotliwości zapytań.

### Ograniczenia, których nie należy mylić z gotowymi funkcjami

- Alerty cenowe nadal sprawdzają próg wyłącznie przy kolejnym wyszukiwaniu w tej przeglądarce; nie działają w tle i nie wysyłają powiadomień push ani e-mail.
- Historia cen jest zbierana od chwili używania aplikacji na danym urządzeniu; nie jest pełną archiwalną bazą rynku.
- Dane użytkownika nadal są lokalne. Logowanie, konta, synchronizacja, skanowanie kodów kreskowych, kupony i automatyczne monitorowanie cen wymagają osobnych integracji i nie są deklarowane jako wdrożone.
- Cache wyszukiwania jest pamięcią procesu serwera; po restarcie usługi zostaje wyczyszczony.

### Kontrola jakości

Uruchom `npm run check` oraz `npm test`. Endpoint diagnostyczny: `/api/health`.


## SmartCart 7.2 — porównanie produktów i ofert

- Widok porównania pokazuje podsumowanie zapisanych wyszukiwań, liczbę ofert, liczbę ofert z pełnym kosztem oraz liczbę dokładnych dopasowań modelu.
- Dla każdego wyszukiwania prezentowanych jest do pięciu najlepszych ofert sprzedawców wraz z ceną produktu, informacją o dostawie, kosztem całkowitym, oceną dopasowania i linkiem do oferty.
- Oferty z nieznanym kosztem dostawy nie są przedstawiane jako najtańsze całkowite. Oferty oznaczone jako niedostępne są przesuwane na koniec i nie wygrywają rankingu.
- Duplikaty tego samego sklepu i adresu oferty są usuwane w widoku porównania.
- Logika porównania znajduje się w `public/comparison.js` i jest testowana niezależnie od interfejsu.
- Moduł porównania jest dołączony do cache PWA.

### Kontrola jakości

`npm run check` sprawdza składnię modułu porównania, a `npm test` obejmuje sortowanie, duplikaty, nieznane dostawy, dostępność i etykiety dopasowania.


## SmartCart 8.0 — Intelligence i analiza ofert

- Nowy moduł `public/intelligence.js` odczytuje z tytułów ofert podstawowe parametry, które da się rozpoznać w tekście: pojemność, RAM/DDR, GPU, CPU, częstotliwość odświeżania, przekątną ekranu i kolor.
- Dla każdego wyniku zestawia parametry rozpoznane w zapytaniu z parametrami w tytule oferty. Wykryte różnice i brakujące informacje są pokazywane jako ostrzeżenia do ręcznej weryfikacji.
- Każda oferta otrzymuje lokalną ocenę jakości 0–100 opartą na dopasowaniu nazwy/modelu, znanym koszcie całkowitym, dostępności i zgodności rozpoznanych parametrów. To jawna heurystyka, a nie zewnętrzny model AI ani gwarancja jakości produktu.
- Sygnały cenowe są liczone tylko wtedy, gdy są co najmniej trzy oferty z dokładnie zgodnym modelem i znanym kosztem całkowitym. Porównanie wykorzystuje medianę. Znacznie niższa cena oznacza jedynie „sprawdź ofertę”, a nie stwierdzenie oszustwa.
- Sortowanie „Najlepsze dopasowanie” uwzględnia teraz ocenę jakości SmartCart Intelligence.
- Moduł jest ładowany przed aplikacją, uwzględniony w cache PWA i sprawdzany przez `npm run check`.

### Ograniczenia SmartCart 8.0

- Parametry są wyciągane z tytułów ofert, a nie z pełnych kart technicznych producentów. Brak parametru w tytule nie oznacza, że produkt go nie ma.
- Analiza cen porównuje tylko oferty z oznaczeniem dokładnego modelu. Nie porównuje bezkrytycznie cen różnych wariantów.
- Serwis wyszukiwania nie dostarcza w obecnej integracji wiarygodnych opinii/recenzji dla każdej oferty, więc analiza recenzji nie jest jeszcze wdrożona.
- Moduł nie używa zewnętrznego LLM; wynik jest lokalną, deterministyczną oceną z opisanymi regułami.

### Testy SmartCart 8.0

Testy obejmują ekstrakcję specyfikacji, konflikty i brakujące parametry, medianę, ograniczenie sygnałów cenowych do zgodnych modeli oraz niezmienność cen źródłowych.


## SmartCart 9.0 — uniwersalne porównywanie parametrów

- Moduł Intelligence rozpoznaje kategorię produktu na podstawie zapytania i dobiera do niej zestaw cech.
- Kategorie obejmują m.in. telefony, laptopy, monitory, wędki, kołowrotki, lodówki, opony, samochody i buty.
- Porównywane cechy są wyświetlane z czytelnymi etykietami, np. długość, ciężar wyrzutowy, przełożenie, rozmiar opony, sezon, materiał, rozmiar buta, pojemność, klasa energetyczna, rozdzielczość i matryca.
- Parametry są zestawiane pomiędzy zapytaniem użytkownika a tytułem znalezionej oferty. Konflikt oznacza wykrytą różnicę, a brak oznacza wyłącznie, że informacji nie znaleziono w tytule.
- Dla nieznanych kategorii nadal działają ogólne rozpoznawanie koloru, wagi, mocy, wymiarów i pojemności.
- Interfejs pokazuje wykrytą kategorię oraz nazwy rozpoznanych parametrów.
- Dodano testy dla wędek, butów, opon, lodówek, monitorów i brakujących danych.

### Ograniczenia SmartCart 9.0

- To rozszerzalny system reguł lokalnych, a nie model AI ani katalog wszystkich specyfikacji świata. Lista kategorii i wzorców będzie wymagała dalszego rozbudowywania.
- Analiza wykorzystuje tekst zapytania i tytuł oferty. Nie pobiera automatycznie pełnych kart technicznych producenta.
- Nie każdy parametr da się wywnioskować z nazwy. Brak danych nie jest dowodem, że produkt nie ma danej cechy.
- Różne jednostki i odmienne zapisy mogą wymagać normalizacji; przed zakupem należy zweryfikować specyfikację u sprzedawcy.


## SmartCart — wyszukiwanie wieloźródłowe (Allegro)

Wyszukiwanie może korzystać równolegle z:
- **Google Shopping / Google Immersive Product** przez SerpApi (zmienna `SERPAPI_KEY`).
- **Allegro REST API** przez oficjalny endpoint ofert publicznych (zmienne `ALLEGRO_CLIENT_ID` i `ALLEGRO_CLIENT_SECRET`).

Można skonfigurować jedno źródło albo oba. Jeśli jedno źródło chwilowo zawiedzie, aplikacja pokaże wyniki z drugiego i poinformuje o błędzie źródła. W wynikach widoczna jest lista źródeł, z których pobrano oferty.

### Konfiguracja Allegro
1. Zarejestruj aplikację w oficjalnym portalu Allegro Developers i uzyskaj Client ID oraz Client Secret.
2. Ustaw w środowisku serwera zmienne `ALLEGRO_CLIENT_ID` i `ALLEGRO_CLIENT_SECRET` (np. w Render → Environment). Nie umieszczaj sekretów w repozytorium ani w kodzie przeglądarki.
3. Uruchom ponownie usługę. Endpoint `/api/health` pokaże, czy integracja Allegro jest skonfigurowana, bez ujawniania danych logowania.
4. Wyszukiwanie automatycznie połączy wyniki Allegro i Google Shopping, usunie duplikaty i zachowa informację o źródle.

Integracja używa OAuth Client Credentials i oficjalnego publicznego endpointu `/offers/listing`. Nie wymaga logowania użytkownika do Allegro i nie składa zamówień. Liczba wyników jest ograniczona zmienną `ALLEGRO_SEARCH_LIMIT` (domyślnie 20, maksymalnie 60).

**Ograniczenia:** API Allegro nie musi udostępniać kosztu dostawy dla każdej oferty. W takim przypadku SmartCart pokazuje dostawę jako nieznaną. Nawet jeśli API zgłasza darmową dostawę, nie jest to potwierdzenie wszystkich opłat checkoutu, dlatego koszt całkowity pozostaje niezweryfikowany. Wyniki zależą od dostępności i limitów API.
