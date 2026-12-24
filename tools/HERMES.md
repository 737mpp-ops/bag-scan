# Проверка на Hermès

Hermès отказва (403) на програми от GitHub Actions. Това не се заобикаля. Списъкът се чете от Claude с WebFetch, който сайтът допуска, и само при уговорените часове.

Страници (добави `?page=N&d=ГГГГММДДЧЧ`, иначе може да дойде стара снимка):

- nl: https://www.hermes.com/nl/en/category/women/bags-and-small-leather-goods/bags-and-clutches/ (3 страници)
- uk: https://www.hermes.com/uk/en/category/women/bags-and-small-leather-goods/bags-and-clutches/ (2 страници)
- fr: https://www.hermes.com/fr/fr/category/femme/sacs-et-petite-maroquinerie/sacs-et-pochettes/ (2 страници)

Въпрос към страницата: „Output every product as one line: CODE;name;color;price as plain integer. CODE is the part of the product URL starting with H and digits at its end. No other text except a last line TOTAL;<total items shown on page>;<number of products listed>“

1. `git pull`, после прочети страниците на магазина. Ако отговорът е „stored copy“ от друг ден, не го брой за прочетен.
2. Подай всички редове наведнъж: `python3 tools/hermes.py nl < редове`. Ако страница липсва или броят е по-малък от TOTAL с повече от 3, добави `--partial`. Ако нищо не се прочете, спри и не променяй файла.
3. При събитие `model` или `version` отвори страницата на чантата и провери, че името и кодът са верни. Сгрешеното се маха и от `items`, и от `events`.
4. Ако новият модел е в `data/upcoming.json`, няма нужда от промяна: приложението само го маха от „Очаква се“.
5. Качи `data/hermes.json` в `main`. Останалото е автоматично.
