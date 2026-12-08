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
