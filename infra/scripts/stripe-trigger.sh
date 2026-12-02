#!/usr/bin/env sh
set -eu

compose="docker compose --env-file .env -f infra/compose/compose.dev.yml --profile stripe"

for event in \
  checkout.session.completed \
  customer.subscription.created \
  customer.subscription.updated \
  customer.subscription.deleted \
  invoice.payment_failed; do
  $compose run --rm stripe-cli trigger "$event"
done
