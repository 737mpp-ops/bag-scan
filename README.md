# Bag Scan

Новите модели на Hermès в европейските онлайн магазини и чанти втора употреба от 9 магазина.
Приложението се отваря на https://737mpp-ops.github.io/bag-scan/ и се добавя на началния екран на Android и iPhone.

- `index.html`, `app.js`, `lib.js`, `sw.js`, `style.css`: приложението, без външни библиотеки. При промяна вдигни `VERSION` в `sw.js`.
- `tools/shops.py`: чантите втора употреба. Пуска се на два часа от GitHub Actions и записва в клона `data`.
- `tools/hermes.py`, `data/hermes.json`: Hermès, виж [tools/HERMES.md](tools/HERMES.md).
- `.github/workflows/notify.yml`: при нов модел отваря issue, за да дойде известие от GitHub.
- Проверки: `python3 tests/test_shops.py; python3 tests/test_hermes.py; node tests/test_lib.mjs`
