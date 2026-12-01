import os
import tempfile
from pathlib import Path

# Configure the application before importing it: isolate the database and keep
# startup side effects (synthetic generator/seeding) disabled.
_TEST_DB = Path(tempfile.mkdtemp(prefix="pulslog-tests-")) / "telemetry.db"
os.environ["DB_PATH"] = str(_TEST_DB)
os.environ["ENABLE_GENERATOR"] = "false"
os.environ["SEED_EVENTS_COUNT"] = "0"

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app import database  # noqa: E402
from app.main import app  # noqa: E402


@pytest.fixture(scope="session", autouse=True)
def _database_schema() -> None:
    database.init_db()


@pytest.fixture(autouse=True)
def _clean_events() -> None:
    with database.get_connection() as conn:
        conn.execute("DELETE FROM events")
        conn.commit()
    yield


@pytest.fixture()
def client() -> TestClient:
    with TestClient(app) as test_client:
        yield test_client
