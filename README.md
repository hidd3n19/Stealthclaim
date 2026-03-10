# StealthClaim

StealthClaim is a Starknet project with:

- Cairo contracts in `stealthclaim_contracts`
- a Next.js frontend in `stealthclaim_frontend`
- local deployment and helper scripts in `scripts`

This repository is prepared for GitHub publishing with local secrets and private working files excluded from version control.

## Local setup

Use example env files as templates:

- `cp .env.example .env`
- `cp stealthclaim_frontend/.env.example stealthclaim_frontend/.env.local`

Then fill in your own values locally.

## Notes

- Only `README` markdown files are intended to be committed.
- Local account exports, keystores, generated JSON data, and `.env` files are ignored.
- Review `git status` before pushing if you add new deployment artifacts.
# Stealthclaim
