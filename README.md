# PulsLog — Analizator logów i metryk wydajności

Aplikacja webowa do zbierania zdarzeń HTTP, agregowania ich w kubełkach czasowych (Pandas), wykrywania anomalii opóźnień i błędów oraz wizualizacji szeregów czasowych na żywo przez SSE.

## Uruchomienie przez Docker Compose (zalecane)

```bash
docker compose up --build
```

- Dashboard SPA: `http://localhost:3000`
- Backend FastAPI (Swagger/OpenAPI): `http://localhost:8000/docs`
- Trwały plik SQLite (tryb WAL): przechowywany w wolumenie `sqlite_data` (`/data/telemetry.db`).

## Uruchomienie lokalne (tryb deweloperski)

### 1. Backend (Python + FastAPI + Pandas + SQLite)

```bash
cd backend
python -m venv .venv
source .venv/bin/activate  # Windows: .venv\Scripts\activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

Przy pierwszym starcie baza SQLite zostanie automatycznie utworzona z indeksami na `timestamp` oraz zasilona zestawem ~5 000 historycznych rekordów z ostatnich 24 godzin.

### 2. Frontend (TypeScript + React + Vite + Apache ECharts)

W głównym katalogu repozytorium:

```bash
npm install --legacy-peer-deps
npm run dev
```

Serwer deweloperski Vite działa na `http://localhost:3000` i automatycznie przekierowuje żądania `/api/*` do `http://127.0.0.1:8000`.

### 3. Zewnętrzny generator paczek zdarzeń (opcjonalnie)

```bash
cd backend
python load_generator.py --url http://127.0.0.1:8000/api/events --interval 3 --batch-size 15
```

## Testy

### Backend (pytest)

```bash
cd backend
python -m venv .venv
source .venv/bin/activate  # Windows: .venv\Scripts\activate
pip install -r requirements-dev.txt
pytest
```

Testy używają tymczasowej bazy SQLite, wyłączają generator w tle i nie dotykają
`data/telemetry.db`. Obejmują walidację schematów, warstwę SQLite, analitykę Pandas
(percentyle, kubełki, detekcję anomalii), kontrakt API oraz strumień SSE.

### Frontend (Vitest + Testing Library)

```bash
npm install
npm test          # jednorazowy przebieg
npm run test:watch
npm run lint      # tsc --noEmit
```

Testy obejmują klienta API, store Zustań, symulator ruchu, formatowanie oraz
komponenty logów, alertów, KPI i rankingu endpointów.
