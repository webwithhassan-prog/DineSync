#!/bin/sh
set -eu
# Run from the project root after setting up the repository and private credentials.
docker compose --env-file deploy/production.env -f deploy/compose.yml exec -T api python backup.py
docker compose --env-file deploy/production.env -f deploy/compose.yml --profile backup run --rm backup
docker compose --env-file deploy/production.env -f deploy/compose.yml --profile backup run --rm backup check
