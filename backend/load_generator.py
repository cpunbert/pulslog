"""
Niezależny skrypt CLI wysyłający paczki zdarzeń HTTP na POST /api/events.
Użycie:
  python load_generator.py --url http://localhost:8000/api/events --interval 2 --batch-size 20
"""

import argparse
import time
import httpx

from app.generator import generate_live_batch


def main() -> None:
    parser = argparse.ArgumentParser(description="Generator paczek zdarzeń HTTP dla PulsLog")
    parser.add_argument("--url", default="http://127.0.0.1:8000/api/events", help="Docelowy URL ingestu")
    parser.add_argument("--interval", type=float, default=3.0, help="Odstęp między paczkami (sekundy)")
    parser.add_argument("--batch-size", type=int, default=15, help="Liczba zdarzeń w paczce")
    args = parser.parse_args()

    print(f"Wysyłanie paczek ({args.batch_size} zdarzeń) co {args.interval}s na {args.url}...")
    with httpx.Client(timeout=5.0) as client:
        while True:
            batch = generate_live_batch(batch_size=args.batch_size)
            payload = {"events": [ev.model_dump(mode="json") for ev in batch]}
            try:
                resp = client.post(args.url, json=payload)
                resp.raise_for_status()
                print(f"[OK] Wysłano paczkę: {resp.json()}")
            except Exception as exc:
                print(f"[BŁĄD] Nie udało się wysłać paczki: {exc}")
            time.sleep(args.interval)


if __name__ == "__main__":
    main()
